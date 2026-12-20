import { Link } from 'react-router-dom';
import { formatNpr, type ProductSummary } from '@store/shared';
import { ProductImage } from './ui';

export function ProductCard({ product }: { product: ProductSummary }) {
  const priceLabel =
    product.price_min === product.price_max
      ? formatNpr(product.price_min)
      : `${formatNpr(product.price_min)} – ${formatNpr(product.price_max)}`;

  return (
    <article className="group card overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
      <Link to={`/products/${product.slug}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden bg-sand-100">
          <ProductImage
            src={product.primary_image?.url}
            alt={product.primary_image?.alt_text || product.name}
            className="h-full w-full transition duration-300 group-hover:scale-[1.02]"
          />
          {!product.in_stock ? (
            <span className="absolute left-3 top-3 rounded-full bg-stone-900/85 px-2.5 py-1 text-xs font-semibold text-white">
              Out of stock
            </span>
          ) : product.is_featured ? (
            <span className="absolute left-3 top-3 rounded-full bg-brand-700 px-2.5 py-1 text-xs font-semibold text-white">
              Featured
            </span>
          ) : null}
        </div>
        <div className="p-4">
          {product.category ? (
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {product.category.name}
            </p>
          ) : null}
          <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-stone-900 group-hover:text-brand-800">
            {product.name}
          </h3>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-stone-900">{priceLabel}</p>
            <span className="text-xs text-stone-500">{product.total_stock} in stock</span>
          </div>
        </div>
      </Link>
    </article>
  );
}
