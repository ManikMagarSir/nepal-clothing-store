import { useCallback, useEffect, useState } from 'react';
import { formatKathmanduDateTime, type Review } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert, EmptyState, LoadingBlock } from '../components/ui';

export function AdminReviewsPage() {
  const { token } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ items: Review[] }>('/api/admin/reviews', { token });
      setReviews(data.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function togglePublished(review: Review) {
    if (!token) return;
    setBusyId(review.id);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest<{ review: Review }>(`/api/admin/reviews/${review.id}`, {
        method: 'PATCH',
        token,
        body: { is_published: !review.is_published },
      });
      setReviews((previous) =>
        previous.map((entry) => (entry.id === review.id ? data.review : entry)),
      );
      setSuccess(data.review.is_published ? 'Review published.' : 'Review hidden from storefront.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-stone-900">Product reviews</h2>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}
      {loading ? (
        <LoadingBlock label="Loading reviews…" />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="No reviews yet"
          description="Verified buyers can leave reviews after a delivered order contains the product."
        />
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li key={review.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-stone-900">
                    {review.title || 'Untitled review'}{' '}
                    <span
                      className="text-sm font-normal text-amber-600"
                      aria-label={`${review.rating} out of 5 stars`}
                    >
                      {'★'.repeat(review.rating)}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {review.reviewer_name || 'Verified buyer'} ·{' '}
                    {formatKathmanduDateTime(review.created_at)}
                  </p>
                </div>
                <span
                  className={`badge ${review.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'}`}
                >
                  {review.is_published ? 'Published' : 'Hidden'}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm text-stone-700">{review.body}</p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-stone-500">
                  Product: {review.product_name ?? review.product_id}
                </span>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => void togglePublished(review)}
                  disabled={busyId === review.id}
                >
                  {review.is_published ? 'Hide from storefront' : 'Publish review'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
