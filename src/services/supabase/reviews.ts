import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Store,
} from '../../types/marketplace';

export interface StoreRatingResult {
  ok: boolean;
  error?: string;
  rating?: number;
  reviewCount?: number;
}

/**
 * Submits a verified store rating through the submit_store_rating RPC, which
 * only accepts ratings from the buyer of a completed order (once per order).
 */
export async function submitStoreRatingToSupabase(
  orderId: string,
  rating: number,
  comment: string,
  customerPhone?: string
): Promise<StoreRatingResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('submit_store_rating', {
    p_order_id: orderId,
    p_rating: rating,
    p_comment: comment,
    p_customer_phone: customerPhone ?? null,
  });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string; rating?: number; review_count?: number };
  return {
    ok: Boolean(payload.ok),
    error: payload.error,
    rating: typeof payload.rating === 'number' ? payload.rating : undefined,
    reviewCount: typeof payload.review_count === 'number' ? payload.review_count : undefined,
  };
}

export interface ProductReviewSubmitResult {
  ok: boolean;
  error?: string;
  rating?: number;
  reviewCount?: number;
}

/**
 * Submits a verified product review through the submit_product_review RPC:
 * only the buyer of a completed order containing the product, once per
 * order+product.
 */
export async function submitProductReviewToSupabase(
  orderId: string,
  productId: string,
  rating: number,
  comment: string,
  author?: string,
  customerPhone?: string,
  images?: string[]
): Promise<ProductReviewSubmitResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('submit_product_review', {
    p_order_id: orderId,
    p_product_id: productId,
    p_rating: rating,
    p_comment: comment,
    p_author: author ?? '',
    p_customer_phone: customerPhone ?? null,
    p_images: images && images.length > 0 ? images : [],
  });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string; rating?: number; review_count?: number };
  return {
    ok: Boolean(payload.ok),
    error: payload.error,
    rating: typeof payload.rating === 'number' ? payload.rating : undefined,
    reviewCount: typeof payload.review_count === 'number' ? payload.review_count : undefined,
  };
}


/** Store member adds or updates the merchant reply on a review. */
export async function replyToReviewInSupabase(reviewId: string, reply: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('product_reviews')
    .update({ merchant_reply: reply })
    .eq('id', reviewId);
  return !error;
}

/** Anyone can report a review for admin moderation. */
export async function reportReviewToSupabase(
  reviewId: string,
  targetName: string,
  reason: string,
  reporterLabel: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('content_reports').insert({
    target_type: 'review',
    target_id: reviewId,
    target_name: targetName.slice(0, 120),
    reason: reason.slice(0, 300),
    reporter_label: reporterLabel.slice(0, 80),
  });
  return !error;
}
