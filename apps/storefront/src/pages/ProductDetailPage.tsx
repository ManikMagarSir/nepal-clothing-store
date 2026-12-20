import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatKathmanduDateTime, formatNpr, type ProductDetail, type Review } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { useCart } from '../contexts/cart-context';
import { Alert, EmptyState, LoadingBlock, ProductImage } from '../components/ui';

function Stars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} out of 5 stars`} className="text-amber-500">
      {'★'.repeat(rating)}
      <span className="text-stone-300">{'★'.repeat(Math.max(0, 5 - rating))}</span>
    </span>
  );
}

export function ProductDetailPage() {
  const { slug = '' } = useParams();
  const { token } = useAuth();
  const cart = useCart();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      setNotFound(false);
      setProduct(null);
      setAdded(false);
      setAddError(null);
      try {
        const data = await apiRequest<{ product: ProductDetail }>(
          `/api/products/${encodeURIComponent(slug)}`,
        );
        if (!active) return;
        setProduct(data.product);
        setImageIndex(0);
        const firstVariant = data.product.variants[0];
        setSelectedColor(firstVariant?.color ?? '');
        setSelectedSize(firstVariant?.size ?? '');
        setQuantity(1);
        try {
          const reviewData = await apiRequest<{ items: Review[] }>(
            `/api/products/${encodeURIComponent(slug)}/reviews`,
          );
          if (active) setReviews(reviewData.items);
        } catch {
          if (active) setReviews([]);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof Error && err.message.toLowerCase().includes('not found'))
          setNotFound(true);
        else setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug]);

  const colors = useMemo(() => {
    if (!product) return [];
    const map = new Map<string, string | null>();
    for (const variant of product.variants) {
      if (!map.has(variant.color)) map.set(variant.color, variant.color_hex);
    }
    return Array.from(map.entries()).map(([color, hex]) => ({ color, hex }));
  }, [product]);

  const sizesForColor = useMemo(
    () => (product ? product.variants.filter((variant) => variant.color === selectedColor) : []),
    [product, selectedColor],
  );

  const selectedVariant = useMemo(
    () =>
      product?.variants.find(
        (variant) => variant.color === selectedColor && variant.size === selectedSize,
      ) ?? null,
    [product, selectedColor, selectedSize],
  );

  if (loading) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading product…" />
      </div>
    );
  }

  if (notFound || (!product && !error)) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Product not found"
          description="This product may have been removed or is not available."
        >
          <Link to="/products" className="btn-primary">
            Back to shop
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container-page py-10">
        <Alert variant="error" title="Could not load this product">
          {error}
        </Alert>
      </div>
    );
  }

  const images = product.images;
  const activeImage = images[imageIndex] ?? images[0] ?? null;
  const stock = selectedVariant?.stock ?? 0;
  const priceLabel =
    product.price_min === product.price_max
      ? formatNpr(product.price_min)
      : `${formatNpr(product.price_min)} – ${formatNpr(product.price_max)}`;

  async function handleAddToCart() {
    if (!product || !selectedVariant) return;
    setAdding(true);
    setAddError(null);
    setAdded(false);
    try {
      await cart.addItem(product, selectedVariant, quantity);
      setAdded(true);
    } catch (err) {
      setAddError(getErrorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  async function handleReviewSubmit(event: FormEvent) {
    event.preventDefault();
    if (!product || !token) return;
    setSubmittingReview(true);
    setReviewError(null);
    setReviewSuccess(null);
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        token,
        body: {
          product_id: product.id,
          rating: reviewRating,
          title: reviewTitle.trim() || null,
          body: reviewBody.trim(),
        },
      });
      setReviewSuccess('Thank you! Your review has been published.');
      setReviewTitle('');
      setReviewBody('');
      setReviewRating(5);
      const reviewData = await apiRequest<{ items: Review[] }>(
        `/api/products/${encodeURIComponent(product.slug)}/reviews`,
      );
      setReviews(reviewData.items);
    } catch (err) {
      setReviewError(getErrorMessage(err));
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-stone-500">
        <Link to="/products" className="hover:text-brand-700">
          Shop
        </Link>
        {product.category ? (
          <>
            {' / '}
            <Link
              to={`/products?category=${encodeURIComponent(product.category.slug)}`}
              className="hover:text-brand-700"
            >
              {product.category.name}
            </Link>
          </>
        ) : null}
        {' / '}
        <span className="text-stone-700">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <div className="card overflow-hidden">
            <ProductImage
              src={activeImage?.url}
              alt={activeImage?.alt_text || product.name}
              className="aspect-square w-full"
            />
          </div>
          {images.length > 1 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => setImageIndex(index)}
                  className={`h-20 w-16 flex-none overflow-hidden rounded-lg border-2 ${
                    index === imageIndex ? 'border-brand-600' : 'border-transparent'
                  }`}
                  aria-label={`View image ${index + 1} of ${images.length}`}
                  aria-pressed={index === imageIndex}
                >
                  <ProductImage
                    src={image.url}
                    alt={image.alt_text || product.name}
                    className="h-full w-full"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div>
          {product.category ? (
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
              {product.category.name}
            </p>
          ) : null}
          <h1 className="mt-1 text-2xl font-bold text-stone-900 sm:text-3xl">{product.name}</h1>
          <p className="mt-3 text-2xl font-bold text-stone-900">{priceLabel}</p>
          {selectedVariant && product.price_min !== product.price_max ? (
            <p className="text-sm text-stone-600">
              Selected option: {formatNpr(selectedVariant.price)}
            </p>
          ) : null}
          <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-stone-700">
            {product.description}
          </p>

          {product.variants.length === 0 ? (
            <Alert variant="warning" title="Currently unavailable">
              This product has no available options right now.
            </Alert>
          ) : (
            <div className="mt-6 space-y-5">
              <fieldset>
                <legend className="label">
                  Colour: <span className="font-normal text-stone-600">{selectedColor}</span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {colors.map(({ color, hex }) => (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={selectedColor === color}
                      onClick={() => {
                        setSelectedColor(color);
                        const first = product.variants.find((variant) => variant.color === color);
                        setSelectedSize(first?.size ?? '');
                        setQuantity(1);
                        setAdded(false);
                      }}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${
                        selectedColor === color
                          ? 'border-brand-600 bg-brand-50 text-brand-800'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'
                      }`}
                    >
                      {hex ? (
                        <span
                          className="h-4 w-4 rounded-full border border-stone-300"
                          style={{ backgroundColor: hex }}
                          aria-hidden="true"
                        />
                      ) : null}
                      {color}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="label">Size</legend>
                <div className="flex flex-wrap gap-2">
                  {sizesForColor.map((variant) => (
                    <button
                      key={variant.id}
                      type="button"
                      aria-pressed={selectedSize === variant.size}
                      onClick={() => {
                        setSelectedSize(variant.size);
                        setQuantity(1);
                        setAdded(false);
                      }}
                      className={`rounded-lg border px-3.5 py-2 text-sm font-medium ${
                        selectedSize === variant.size
                          ? 'border-brand-600 bg-brand-50 text-brand-800'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'
                      } ${variant.stock <= 0 ? 'opacity-60' : ''}`}
                    >
                      {variant.size}
                      {variant.stock <= 0 ? ' (out of stock)' : ''}
                    </button>
                  ))}
                </div>
              </fieldset>

              {selectedVariant ? (
                <div aria-live="polite" className="rounded-lg bg-sand-100 px-4 py-3 text-sm">
                  {stock > 0 ? (
                    <p className="font-medium text-emerald-700">
                      In stock – {stock} available{stock <= 5 ? ' (selling fast)' : ''}
                    </p>
                  ) : (
                    <p className="font-medium text-red-700">Out of stock in this size and colour</p>
                  )}
                  <p className="mt-1 text-xs text-stone-600">SKU: {selectedVariant.sku}</p>
                </div>
              ) : null}

              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="quantity" className="label">
                    Quantity
                  </label>
                  <input
                    id="quantity"
                    type="number"
                    min={1}
                    max={Math.max(1, Math.min(stock, 99))}
                    value={quantity}
                    disabled={stock <= 0}
                    onChange={(event) =>
                      setQuantity(
                        Math.min(
                          Math.max(1, Number(event.target.value) || 1),
                          Math.max(1, Math.min(stock, 99)),
                        ),
                      )
                    }
                    className="input w-24"
                  />
                </div>
                <button
                  type="button"
                  className="btn-primary flex-1 sm:flex-none"
                  disabled={!selectedVariant || stock <= 0 || adding}
                  onClick={() => void handleAddToCart()}
                >
                  {adding ? 'Adding…' : stock <= 0 ? 'Out of stock' : 'Add to cart'}
                </button>
              </div>
              {addError ? <Alert variant="error">{addError}</Alert> : null}
              {added ? (
                <Alert variant="success">
                  Added to cart.{' '}
                  <Link to="/cart" className="font-semibold underline">
                    View cart ({cart.count})
                  </Link>
                </Alert>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <section className="mt-14" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading" className="text-xl font-bold text-stone-900">
          Customer reviews {reviews.length > 0 ? `(${reviews.length})` : ''}
        </h2>
        {reviews.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">
            No reviews yet. Reviews can be written by customers after a delivered order.
          </p>
        ) : (
          <ul className="mt-4 space-y-4">
            {reviews.map((review) => (
              <li key={review.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Stars rating={review.rating} />
                    <span className="text-sm font-medium text-stone-800">
                      {review.reviewer_name || 'Verified buyer'}
                    </span>
                  </div>
                  <span className="text-xs text-stone-500">
                    {formatKathmanduDateTime(review.created_at)} · Verified purchase
                  </span>
                </div>
                {review.title ? (
                  <h3 className="mt-2 text-sm font-semibold text-stone-900">{review.title}</h3>
                ) : null}
                <p className="mt-1 whitespace-pre-line text-sm text-stone-700">{review.body}</p>
              </li>
            ))}
          </ul>
        )}

        {token ? (
          <form onSubmit={handleReviewSubmit} className="card mt-6 space-y-4 p-5">
            <h3 className="text-base font-semibold text-stone-900">Write a review</h3>
            <p className="text-xs text-stone-500">
              Reviews are accepted only from customers with a delivered order containing this
              product.
            </p>
            {reviewError ? <Alert variant="error">{reviewError}</Alert> : null}
            {reviewSuccess ? <Alert variant="success">{reviewSuccess}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="review-rating" className="label">
                  Rating
                </label>
                <select
                  id="review-rating"
                  className="input"
                  value={reviewRating}
                  onChange={(event) => setReviewRating(Number(event.target.value))}
                >
                  {[5, 4, 3, 2, 1].map((value) => (
                    <option key={value} value={value}>
                      {value} star{value === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="review-title" className="label">
                  Title (optional)
                </label>
                <input
                  id="review-title"
                  className="input"
                  maxLength={120}
                  value={reviewTitle}
                  onChange={(event) => setReviewTitle(event.target.value)}
                />
              </div>
            </div>
            <div>
              <label htmlFor="review-body" className="label">
                Your review
              </label>
              <textarea
                id="review-body"
                className="input min-h-24"
                required
                minLength={3}
                maxLength={2000}
                value={reviewBody}
                onChange={(event) => setReviewBody(event.target.value)}
              />
            </div>
            <button type="submit" className="btn-primary" disabled={submittingReview}>
              {submittingReview ? 'Submitting…' : 'Submit review'}
            </button>
          </form>
        ) : (
          <p className="mt-4 text-sm text-stone-600">
            <Link to="/login" className="link">
              Sign in
            </Link>{' '}
            to write a review after your order is delivered.
          </p>
        )}
      </section>
    </div>
  );
}
