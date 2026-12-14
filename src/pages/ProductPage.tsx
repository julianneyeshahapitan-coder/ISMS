import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import AppHeader from "../components/AppHeader";
import Avatar from "../components/Avatar";
import BuyBox from "../components/BuyBox";
import ReviewsSection from "../components/ReviewsSection";
import StarRating from "../components/StarRating";
import { assetUrl, getProduct } from "../lib/api";
import type { ProductDetail } from "../lib/api";
import { startChat } from "../lib/inbox";
import { CONDITION_LABEL, formatPrice } from "../lib/products";
import "../styles/products.css";
import "../styles/shop.css";

export default function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [variantId, setVariantId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const productId = Number(id);
    if (!Number.isInteger(productId)) {
      setError("Product not found.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    getProduct(productId)
      .then((p) => {
        if (cancelled) return;
        setProduct(p);
        setError("");
        // Keep the choice the buyer picked if it is still there, otherwise start on the first one in stock.
        setVariantId((current) =>
          p.variants.some((v) => v.id === current)
            ? current
            : (p.variants.find((v) => v.stock > 0) ?? p.variants[0])?.id ?? null
        );
        document.title = `${p.title} | ISMS`;
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load this product.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  // Called after an order or a review, so the stock, sold count, and rating refresh.
  const refresh = () => setReloadKey((k) => k + 1);

  const messageSeller = async () => {
    if (!product) return;
    setChatBusy(true);
    setChatError("");
    try {
      const { chatId } = await startChat({ productId: product.id });
      navigate(`/messages/${chatId}?product=${product.id}`);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not open the chat.");
    } finally {
      setChatBusy(false);
    }
  };

  const chooseVariant = (id: number) => {
    setVariantId(id);
    const photo = product?.variants.find((v) => v.id === id)?.photoUrl;
    if (photo) setActiveUrl(photo);
  };

  // The gallery photos first, then any photo that belongs to a choice.
  const pictures = product
    ? Array.from(new Set([...product.photos, ...product.variants.flatMap((v) => (v.photoUrl ? [v.photoUrl] : []))]))
    : [];
  const mainUrl = activeUrl && pictures.includes(activeUrl) ? activeUrl : (pictures[0] ?? null);

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <Link to="/home" className="back-link">
          &larr; Back to listings
        </Link>

        {loading && <p className="page-subtitle">Loading...</p>}
        {error && <p className="app-error">{error}</p>}

        {product && (
          <>
            <div className="product-detail">
              <div className="gallery">
                <div className="gallery__main">
                  {mainUrl ? <img src={assetUrl(mainUrl)} alt={product.title} /> : <span>No photo</span>}
                </div>
                {pictures.length > 1 && (
                  <div className="gallery__thumbs">
                    {pictures.map((url, i) => (
                      <button
                        key={url}
                        type="button"
                        className={`gallery__thumb${url === mainUrl ? " gallery__thumb--on" : ""}`}
                        aria-label={`Show photo ${i + 1}`}
                        onClick={() => setActiveUrl(url)}
                      >
                        <img src={assetUrl(url)} alt="" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="product-info">
                <h1>{product.title}</h1>
                <p className="product-info__price">{formatPrice(product.price)}</p>

                <p className="rating-line">
                  {product.ratingCount > 0 && product.ratingAverage !== null ? (
                    <>
                      <StarRating value={product.ratingAverage} />
                      <strong>{product.ratingAverage.toFixed(1)}</strong>
                      <a href="#reviews" className="link-strong">
                        {product.ratingCount} {product.ratingCount === 1 ? "review" : "reviews"}
                      </a>
                    </>
                  ) : (
                    <span>No reviews yet</span>
                  )}
                  <span className="rating-line__sep">|</span>
                  <span>
                    <strong>{product.soldCount}</strong> sold
                  </span>
                </p>

                <div className="product-facts">
                  <span className="badge badge--answered">{CONDITION_LABEL[product.condition]}</span>
                  <span className="badge badge--open">{product.categoryName}</span>
                  {product.storeCategoryName && (
                    <span className="badge badge--open">{product.storeCategoryName}</span>
                  )}
                  {product.status !== "active" && (
                    <span className="badge badge--closed">{product.status}</span>
                  )}
                </div>

                {variantId !== null && (
                  <BuyBox
                    key={product.id}
                    product={product}
                    variantId={variantId}
                    onVariantChange={chooseVariant}
                    onChanged={refresh}
                  />
                )}

                <div className="markdown">
                  <ReactMarkdown>{product.description}</ReactMarkdown>
                </div>

                <div className="seller-box">
                  <h2>
                    <Avatar
                      url={product.storeLogoUrl}
                      fallback={product.storeName.trim().charAt(0).toUpperCase() || "S"}
                      size={28}
                    />{" "}
                    Sold by <Link to={"/store/" + product.storeId}>{product.storeName}</Link>
                  </h2>
                  <p>Meet-up spot: {product.meetupLocation || "Agree with the seller"}</p>
                  <p>Delivery: {product.offersDelivery ? "Seller can deliver" : "Meet-up only"}</p>
                  <p>Payment: cash on meet-up or delivery</p>
                  {!product.isOwner && (
                    <>
                      <button
                        type="button"
                        className="btn-small btn-small--outline seller-box__chat"
                        disabled={chatBusy}
                        onClick={() => void messageSeller()}
                      >
                        {chatBusy ? "Opening..." : "Message seller"}
                      </button>
                      {chatError && <p className="field__error">{chatError}</p>}
                    </>
                  )}
                </div>
              </div>
            </div>

            <ReviewsSection productId={product.id} onChanged={refresh} />
          </>
        )}
      </main>
    </>
  );
}