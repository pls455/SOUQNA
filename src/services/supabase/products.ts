import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Product,
} from '../../types/marketplace';

/** Fire-and-forget: tells Bing/Yandex (IndexNow) about new or changed public pages. */
export function pingIndexNow(paths: string[]) {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return;
  void fetch('/api/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths }),
  }).catch(() => undefined);
}

export async function insertProductToSupabase(product: Product): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const id = crypto.randomUUID();
  const { error } = await client.from('products').insert({
    id,
    store_id: product.storeId,
    category_id: product.categoryId || null,
    name: product.name,
    description: product.description,
    price: product.price,
    compare_at_price: product.compareAtPrice ?? null,
    sale_price: product.salePrice ?? null,
    sale_starts_at: product.saleStartsAt ?? null,
    sale_ends_at: product.saleEndsAt ?? null,
    images: product.images,
    sizes: product.sizes,
    colors: product.colors,
    stock: product.stock,
    available: product.available,
    archived: product.archived,
    color_images: product.colorImages ?? {},
    low_stock_threshold: product.lowStockThreshold ?? null,
  });
  if (error) return null;
  if (product.variants && product.variants.length > 0) {
    const ok = await replaceProductVariantsInSupabase(id, product.variants);
    if (!ok) return null;
  }
  pingIndexNow([`/product/${id}`]);
  return id;
}

/**
 * Syncs a product's variant rows with the form state: upserts by
 * (product_id, color, size) so existing rows keep their ids (order history
 * references them), and removes rows the merchant deleted.
 */
export async function replaceProductVariantsInSupabase(
  productId: string,
  variants: Product['variants']
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const rows = variants.map((v) => ({
    product_id: productId,
    color: v.color,
    size: v.size,
    price: v.price ?? null,
    stock: v.stock,
    low_stock_threshold: v.lowStockThreshold ?? null,
  }));
  if (rows.length > 0) {
    const { error } = await client
      .from('product_variants')
      .upsert(rows, { onConflict: 'product_id,color,size' });
    if (error) return false;
  }
  // Remove variants no longer present. Without variants left this clears the table for the product.
  const keepKeys = new Set(rows.map((r) => `${r.color}${r.size}`));
  const { data: existing, error: readError } = await client
    .from('product_variants')
    .select('id, color, size')
    .eq('product_id', productId);
  if (readError) return false;
  const stale = (existing || [])
    .filter((r) => !keepKeys.has(`${r.color}${r.size}`))
    .map((r) => r.id);
  if (stale.length > 0) {
    const { error } = await client.from('product_variants').delete().in('id', stale);
    if (error) return false;
  }
  return true;
}

/** Reads back a product's variants with their real database ids (after insert/sync). */
export async function fetchVariantsForProductsFromSupabase(
  productIds: string[]
): Promise<Map<string, Product['variants']> | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client || productIds.length === 0) return null;
  const { data, error } = await client
    .from('product_variants')
    .select('*')
    .in('product_id', productIds);
  if (error) return null;
  const map = new Map<string, Product['variants']>();
  for (const row of data || []) {
    const list = map.get(String(row.product_id)) ?? [];
    list.push({
      id: String(row.id),
      color: String(row.color || ''),
      size: String(row.size || ''),
      price: row.price != null ? Number(row.price) : undefined,
      stock: Number(row.stock || 0),
      lowStockThreshold: row.low_stock_threshold != null ? Number(row.low_stock_threshold) : undefined,
    });
    map.set(String(row.product_id), list);
  }
  return map;
}

export async function updateProductInSupabase(
  productId: string,
  patch: Partial<Product>
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.price !== undefined) row.price = patch.price;
  if (patch.compareAtPrice !== undefined) row.compare_at_price = patch.compareAtPrice ?? null;
  if (patch.salePrice !== undefined) row.sale_price = patch.salePrice ?? null;
  if (patch.saleStartsAt !== undefined) row.sale_starts_at = patch.saleStartsAt ?? null;
  if (patch.saleEndsAt !== undefined) row.sale_ends_at = patch.saleEndsAt ?? null;
  if (patch.images !== undefined) row.images = patch.images;
  if (patch.sizes !== undefined) row.sizes = patch.sizes;
  if (patch.colors !== undefined) row.colors = patch.colors;
  if (patch.stock !== undefined) row.stock = patch.stock;
  if (patch.available !== undefined) row.available = patch.available;
  if (patch.archived !== undefined) row.archived = patch.archived;
  if (patch.categoryId !== undefined) row.category_id = patch.categoryId || null;
  if (patch.colorImages !== undefined) row.color_images = patch.colorImages ?? {};
  if (patch.lowStockThreshold !== undefined) row.low_stock_threshold = patch.lowStockThreshold ?? null;
  if (Object.keys(row).length > 0) {
    const { error } = await client.from('products').update(row).eq('id', productId);
    if (error) return false;
  }
  pingIndexNow([`/product/${productId}`]);
  if (patch.variants !== undefined) {
    return replaceProductVariantsInSupabase(productId, patch.variants);
  }
  return true;
}

export async function deleteProductFromSupabase(productId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('products').delete().eq('id', productId);
  return !error;
}
