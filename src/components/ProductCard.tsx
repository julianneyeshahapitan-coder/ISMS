import { Link } from "react-router-dom";
import { assetUrl } from "../lib/api";
import type { ProductSummary } from "../lib/api";
import { CONDITION_LABEL, formatPrice } from "../lib/products";
import "../styles/products.css";
import "../styles/shop.css";

export default function ProductCard({ product }: { product: ProductSummary }) {
  return (
    <Link to={`/product/${product.id}`} className="product-card">
      <div className="product-card__img">
        {product.coverUrl ? (
          <img src={assetUrl(product.coverUrl)} alt={product.title} loading="lazy" />
        ) : (
          <span>No photo</span>
        )}
      </div>
      <div className="product-card__body">
        <h3>{product.title}</h3>
        <p className="product-card__price">{formatPrice(product.price)}</p>
        <p className="product-card__meta">
          {CONDITION_LABEL[product.condition]} | {product.storeName}
        </p>
        <p className="product-card__stats">
          {product.ratingCount > 0 && product.ratingAverage !== null && (
            <span className="product-card__rating">
              {"\u2605"} {product.ratingAverage.toFixed(1)}
            </span>
          )}
          {product.soldCount > 0 && <span>{product.soldCount} sold</span>}
          {product.stock === 0 && <span className="product-card__soldout">Sold out</span>}
        </p>
      </div>
    </Link>
  );
}