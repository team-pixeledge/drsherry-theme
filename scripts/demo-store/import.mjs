#!/usr/bin/env node
/**
 * Copies drsherry.com's public content (scripts/demo-store/content.json) into a
 * Shopify store so the Dr Sherry theme can be shown with real products:
 * homepage and press-card images (Files, same filenames the theme references),
 * products with images, collections, pages (with their templates), the blog
 * with its articles, store policies, and the main/footer menus. Everything is matched by handle / filename, so it is safe to re-run:
 * existing items are updated, never duplicated (product images are only added
 * to a product that has none yet).
 *
 * Credentials come from scripts/demo-store/.env (gitignored), never the repo:
 *   SHOPIFY_STORE=getitnutrition.myshopify.com
 *   SHOPIFY_ADMIN_TOKEN=shpat_...            (an installed app's Admin API token)
 * or, for a Dev Dashboard app installed on a store in the same organization:
 *   SHOPIFY_CLIENT_ID=...
 *   SHOPIFY_CLIENT_SECRET=...
 *
 * App scopes needed: write_products, write_files, write_content,
 * write_online_store_navigation, write_publications (+ read_ of each),
 * and write_themes for the theme push.
 *
 *   node scripts/demo-store/import.mjs            # everything
 *   node scripts/demo-store/import.mjs products   # one step: files, products,
 *                                                 # collections, pages, blog, menus
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const API_VERSION = '2025-10';

// --- env -------------------------------------------------------------------
const envFile = join(here, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const store = (process.env.SHOPIFY_STORE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
if (!store.endsWith('.myshopify.com')) fail('Set SHOPIFY_STORE=<handle>.myshopify.com in scripts/demo-store/.env');

async function getToken() {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;
  const id = process.env.SHOPIFY_CLIENT_ID;
  const secret = process.env.SHOPIFY_CLIENT_SECRET;
  if (!id || !secret) fail('Set SHOPIFY_ADMIN_TOKEN, or SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET, in scripts/demo-store/.env');
  const res = await fetch(`https://${store}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  const body = await res.text();
  if (!res.ok) fail(`Getting an access token failed (${res.status}). Is the app installed on ${store}, and is the store in the app's organization?\n${body.slice(0, 400)}`);
  const json = JSON.parse(body);
  console.log(`Access token received (scopes: ${json.scope}).`);
  return json.access_token;
}

let token;
async function gql(query, variables = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://${store}/admin/api/${API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    const json = await res.json();
    if (json.errors) {
      if (JSON.stringify(json.errors).includes('THROTTLED')) { await sleep(2000 * (attempt + 1)); continue; }
      throw new Error(JSON.stringify(json.errors, null, 2));
    }
    return json.data;
  }
  throw new Error('Gave up after repeated throttling');
}
function userErrors(result, label) {
  const errs = result?.userErrors || [];
  if (errs.length) console.warn(`  ! ${label}: ${errs.map((e) => `${(e.field || []).join('.')} ${e.message}`).join('; ')}`);
  return errs.length === 0;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function fail(msg) { console.error(msg); process.exit(1); }

const content = JSON.parse(readFileSync(join(here, 'content.json'), 'utf8'));

// --- publications ------------------------------------------------------------
let onlineStoreId;
async function publish(id) {
  if (!onlineStoreId) {
    const d = await gql(`{ publications(first: 20) { nodes { id name } } }`);
    onlineStoreId = d.publications.nodes.find((p) => p.name === 'Online Store')?.id;
    if (!onlineStoreId) { console.warn('  ! No "Online Store" sales channel found; items stay unpublished.'); onlineStoreId = 'none'; }
  }
  if (onlineStoreId === 'none') return;
  const d = await gql(
    `mutation($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`,
    { id, input: [{ publicationId: onlineStoreId }] },
  );
  userErrors(d.publishablePublish, `publish ${id}`);
}

// --- files ---------------------------------------------------------------------
async function importFiles() {
  console.log(`\nFiles (${content.files.length}) — the homepage, header and footer images`);
  for (const f of content.files) {
    const stem = f.filename.replace(/\.[a-z]+$/i, '');
    const found = await gql(`query($q: String!) { files(first: 5, query: $q) { nodes { ... on MediaImage { id image { url } } } } }`, { q: `filename:${stem}` });
    if (found.files.nodes.some((n) => n.image?.url?.includes(`/${f.filename}`))) { console.log(`  = ${f.filename}`); continue; }
    const d = await gql(
      `mutation($files: [FileCreateInput!]!) { fileCreate(files: $files) { files { id } userErrors { field message } } }`,
      { files: [{ originalSource: f.src, filename: f.filename, contentType: 'IMAGE', alt: '', duplicateResolutionMode: 'RAISE_ERROR' }] },
    );
    if (userErrors(d.fileCreate, f.filename)) console.log(`  + ${f.filename}`);
  }
}

// --- products ------------------------------------------------------------------
async function importProducts() {
  console.log(`\nProducts (${content.products.length})`);
  for (const p of content.products) {
    const existing = await gql(`query($h: String!) { productByIdentifier(identifier: { handle: $h }) { id mediaCount { count } } }`, { h: p.handle });
    const hasMedia = (existing.productByIdentifier?.mediaCount?.count || 0) > 0;
    const input = {
      handle: p.handle,
      title: p.title,
      descriptionHtml: p.body_html,
      vendor: p.vendor || 'Dr Sherry',
      productType: p.product_type || '',
      tags: p.tags,
      // A free product on the live site (price 0) is a placeholder: keep it out of the shop.
      status: Number(p.variants[0].price) > 0 ? 'ACTIVE' : 'DRAFT',
      productOptions: p.options.map((o) => ({ name: o.name, values: o.values.map((v) => ({ name: v })) })),
      variants: p.variants.map((v) => ({
        optionValues: p.options.map((o, i) => ({ optionName: o.name, name: v.options[i] })),
        price: v.price,
        compareAtPrice: v.compare_at_price || null,
        taxable: v.taxable,
        inventoryPolicy: 'CONTINUE',
        inventoryItem: {
          sku: v.sku || null,
          requiresShipping: v.requires_shipping,
          measurement: v.grams ? { weight: { value: v.grams, unit: 'GRAMS' } } : undefined,
        },
      })),
    };
    if (!hasMedia) input.files = p.images.map((i) => ({ originalSource: i.src, alt: i.alt, contentType: 'IMAGE' }));
    const d = await gql(
      `mutation($input: ProductSetInput!, $identifier: ProductSetIdentifiers) {
        productSet(input: $input, identifier: $identifier, synchronous: true) { product { id } userErrors { field message } }
      }`,
      { input, identifier: existing.productByIdentifier ? { handle: p.handle } : null },
    );
    if (!userErrors(d.productSet, p.handle)) continue;
    await publish(d.productSet.product.id);
    console.log(`  ${existing.productByIdentifier ? '~' : '+'} ${p.title}${hasMedia ? '' : ` (${p.images.length} images)`}`);
  }
}

async function productIds(handles) {
  const ids = [];
  for (const h of handles) {
    const d = await gql(`query($h: String!) { productByIdentifier(identifier: { handle: $h }) { id } }`, { h });
    if (d.productByIdentifier) ids.push(d.productByIdentifier.id);
    else console.warn(`  ! product ${h} not found (run the products step first)`);
  }
  return ids;
}

// --- collections ---------------------------------------------------------------
async function importCollections() {
  console.log(`\nCollections (${content.collections.length})`);
  for (const c of content.collections) {
    const ids = await productIds(c.products);
    const existing = await gql(`query($h: String!) { collectionByIdentifier(identifier: { handle: $h }) { id } }`, { h: c.handle });
    let id = existing.collectionByIdentifier?.id;
    const input = { title: c.title, handle: c.handle, descriptionHtml: c.description || '' };
    if (c.image) input.image = { src: c.image, altText: c.title };
    if (id) {
      const d = await gql(`mutation($input: CollectionInput!) { collectionUpdate(input: $input) { collection { id } userErrors { field message } } }`, { input: { ...input, id } });
      userErrors(d.collectionUpdate, c.handle);
      // Add any product not in it yet (adding one already there is an error, so check first).
      const cur = await gql(`query($id: ID!) { collection(id: $id) { products(first: 100) { nodes { id } } } }`, { id });
      const missing = ids.filter((pid) => !cur.collection.products.nodes.some((n) => n.id === pid));
      if (missing.length) {
        const a = await gql(`mutation($id: ID!, $p: [ID!]!) { collectionAddProducts(id: $id, productIds: $p) { userErrors { field message } } }`, { id, p: missing });
        userErrors(a.collectionAddProducts, `${c.handle} products`);
      }
      console.log(`  ~ ${c.title} (${ids.length} products)`);
    } else {
      const d = await gql(`mutation($input: CollectionInput!) { collectionCreate(input: $input) { collection { id } userErrors { field message } } }`, { input: { ...input, products: ids } });
      if (!userErrors(d.collectionCreate, c.handle)) continue;
      id = d.collectionCreate.collection.id;
      console.log(`  + ${c.title} (${ids.length} products)`);
    }
    await publish(id);
  }
}

// --- pages ---------------------------------------------------------------------
async function importPages() {
  console.log(`\nPages (${content.pages.length})`);
  for (const p of content.pages) {
    const found = await gql(`query($q: String!) { pages(first: 1, query: $q) { nodes { id handle } } }`, { q: `handle:${p.handle}` });
    const page = found.pages.nodes.find((n) => n.handle === p.handle);
    const input = { title: p.title, handle: p.handle, body: p.body_html || '', isPublished: true };
    const suffix = content.page_templates?.[p.handle];
    if (suffix) input.templateSuffix = suffix;
    if (page) {
      const d = await gql(`mutation($id: ID!, $page: PageUpdateInput!) { pageUpdate(id: $id, page: $page) { page { id } userErrors { field message } } }`, { id: page.id, page: input });
      if (userErrors(d.pageUpdate, p.handle)) console.log(`  ~ ${p.title}`);
    } else {
      const d = await gql(`mutation($page: PageCreateInput!) { pageCreate(page: $page) { page { id } userErrors { field message } } }`, { page: input });
      if (userErrors(d.pageCreate, p.handle)) console.log(`  + ${p.title}`);
    }
  }
}

// --- blog ----------------------------------------------------------------------
async function importBlog() {
  const b = content.blog;
  console.log(`\nBlog "${b.title}" (${b.articles.length} articles)`);
  const found = await gql(`query($q: String!) { blogs(first: 5, query: $q) { nodes { id handle } } }`, { q: `handle:${b.handle}` });
  let blogId = found.blogs.nodes.find((n) => n.handle === b.handle)?.id;
  if (!blogId) {
    const d = await gql(`mutation($blog: BlogCreateInput!) { blogCreate(blog: $blog) { blog { id } userErrors { field message } } }`, { blog: { title: b.title, handle: b.handle } });
    if (!userErrors(d.blogCreate, b.handle)) return;
    blogId = d.blogCreate.blog.id;
  }
  for (const a of b.articles) {
    const f = await gql(`query($q: String!) { articles(first: 5, query: $q) { nodes { id handle blog { id } } } }`, { q: `handle:${a.handle}` });
    const art = f.articles.nodes.find((n) => n.handle === a.handle && n.blog.id === blogId);
    const input = {
      title: a.title, handle: a.handle, body: a.body_html, tags: a.tags,
      author: { name: 'Dr. Sherry Ross' }, isPublished: true, publishDate: a.published_at,
    };
    if (a.image) input.image = { url: a.image, altText: a.title };
    if (art) {
      const d = await gql(`mutation($id: ID!, $article: ArticleUpdateInput!) { articleUpdate(id: $id, article: $article) { article { id } userErrors { field message } } }`, { id: art.id, article: input });
      if (userErrors(d.articleUpdate, a.handle)) console.log(`  ~ ${a.title}`);
    } else {
      const d = await gql(`mutation($article: ArticleCreateInput!) { articleCreate(article: $article) { article { id } userErrors { field message } } }`, { article: { ...input, blogId } });
      if (userErrors(d.articleCreate, a.handle)) console.log(`  + ${a.title}`);
    }
  }
}

// --- policies -------------------------------------------------------------------
async function importPolicies() {
  const entries = Object.entries(content.policies || {});
  console.log(`\nPolicies (${entries.length})`);
  for (const [type, body] of entries) {
    const d = await gql(`mutation($p: ShopPolicyInput!) { shopPolicyUpdate(shopPolicy: $p) { shopPolicy { id } userErrors { field message } } }`, { p: { type, body } });
    if (userErrors(d.shopPolicyUpdate, type)) console.log(`  ~ ${type}`);
  }
}

// --- menus ---------------------------------------------------------------------
async function resourceId(kind, handle) {
  const q = {
    page: [`query($q: String!) { pages(first: 1, query: $q) { nodes { id handle } } }`, 'pages'],
    blog: [`query($q: String!) { blogs(first: 1, query: $q) { nodes { id handle } } }`, 'blogs'],
  }[kind];
  if (kind === 'collection') {
    const d = await gql(`query($h: String!) { collectionByIdentifier(identifier: { handle: $h }) { id } }`, { h: handle });
    return d.collectionByIdentifier?.id;
  }
  if (kind === 'product') {
    const d = await gql(`query($h: String!) { productByIdentifier(identifier: { handle: $h }) { id } }`, { h: handle });
    return d.productByIdentifier?.id;
  }
  const d = await gql(q[0], { q: `handle:${handle}` });
  return d[q[1]].nodes.find((n) => n.handle === handle)?.id;
}

async function item(title, kind, handleOrUrl, children = []) {
  const it = { title, items: children };
  if (kind === 'home') it.type = 'FRONTPAGE';
  else if (kind === 'all') it.type = 'CATALOG';
  else if (kind === 'http') { it.type = 'HTTP'; it.url = handleOrUrl; }
  else {
    const id = await resourceId(kind, handleOrUrl);
    if (!id) { console.warn(`  ! ${kind} ${handleOrUrl} not found; menu link "${title}" skipped`); return null; }
    it.type = { page: 'PAGE', blog: 'BLOG', collection: 'COLLECTION', product: 'PRODUCT' }[kind];
    it.resourceId = id;
  }
  return it;
}
const compact = (list) => list.filter(Boolean);

async function upsertMenu(handle, title, items) {
  const f = await gql(`{ menus(first: 50) { nodes { id handle } } }`);
  const menu = f.menus.nodes.find((m) => m.handle === handle);
  if (menu) {
    const d = await gql(`mutation($id: ID!, $title: String!, $handle: String, $items: [MenuItemUpdateInput!]!) { menuUpdate(id: $id, title: $title, handle: $handle, items: $items) { menu { id } userErrors { field message } } }`, { id: menu.id, title, handle, items });
    if (userErrors(d.menuUpdate, handle)) console.log(`  ~ ${title}`);
  } else {
    const d = await gql(`mutation($title: String!, $handle: String!, $items: [MenuItemCreateInput!]!) { menuCreate(title: $title, handle: $handle, items: $items) { menu { id } userErrors { field message } } }`, { title, handle, items });
    if (userErrors(d.menuCreate, handle)) console.log(`  + ${title}`);
  }
}

async function importMenus() {
  console.log('\nMenus');
  const main = compact([
    await item('Home', 'home'),
    await item('About', 'page', 'about'),
    await item('Shop', 'all', null, compact([
      await item('Sexual Wellness Products', 'collection', 'sexual-wellness-products'),
      await item('Books by Dr. Sherry', 'collection', 'books-by-dr-sherry'),
      await item('Vagina Revolution Tee Shirt', 'product', 'the-vagina-revolution-is-on-tee-shirts'),
      await item('Oneself by Dr. Sherry', 'http', 'https://oneselfbydrsherry.com/'),
    ])),
    await item('Education', 'blog', content.blog.handle, compact([
      await item('Blogs by Dr Sherry', 'blog', content.blog.handle),
      await item('Articles featuring Dr Sherry', 'page', 'articles'),
      await item('Media', 'page', 'media'),
      await item('Podcasts', 'page', 'podcasts'),
    ])),
    await item('Contact Dr Sherry', 'page', 'contact-us'),
    await item('Book an appointment', 'product', 'book-an-appointment'),
  ]);
  await upsertMenu('main-menu', 'Main menu', main);
  const footer = compact([
    await item('About Dr. Sherry', 'page', 'about'),
    await item('Contact', 'page', 'contact-us'),
    await item('Blog', 'blog', content.blog.handle),
    await item('Lady Parts', 'page', 'lady-parts'),
    await item('Dr Sherry Approved', 'page', 'dr-sherry-approved'),
  ]);
  await upsertMenu('footer', 'Footer menu', footer);
}

// --- run -------------------------------------------------------------------------
const steps = { files: importFiles, products: importProducts, collections: importCollections, pages: importPages, blog: importBlog, policies: importPolicies, menus: importMenus };
const only = process.argv[2];
if (only && !steps[only]) fail(`Unknown step "${only}". Steps: ${Object.keys(steps).join(', ')}`);
token = await getToken();
const shop = await gql(`{ shop { name myshopifyDomain } }`);
console.log(`Importing into ${shop.shop.name} (${shop.shop.myshopifyDomain})`);
for (const [name, fn] of Object.entries(steps)) {
  if (!only || only === name) await fn();
}
console.log('\nDone.');
