import { useEffect, useRef, useState } from 'react';
import { Droplets, Info, ShoppingCart } from 'lucide-react';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatPreciseLitres } from '../../utils/formatWater';

const periodLabel = (period) => (period === 'daily' ? 'today' : period === 'monthly' ? 'this month' : 'in total');

const decimalsOf = (text) => (text.includes('.') ? text.split('.')[1].length : 0);

// Mirrors the backend rules (waterPurchaseService.parseLitres) for instant
// feedback. The backend re-checks everything and computes the real amount.
export const validateLitres = (text, pricing) => {
  const { minLitres = 1, maxLitres = 500, litreStep = 1 } = pricing || {};
  const value = String(text ?? '').trim();
  if (!value) return 'Enter the number of litres to buy.';
  if (!/^\d+(\.\d+)?$/.test(value)) return 'Use digits only, for example 5.';
  const litres = Number(value);
  if (!(litres > 0)) return 'Litres must be greater than 0.';
  if (litres < minLitres) return `The minimum purchase is ${minLitres} L.`;
  if (litres > maxLitres) return `The maximum purchase is ${maxLitres} L at a time.`;
  const scale = 10 ** Math.max(decimalsOf(String(litreStep)), decimalsOf(value));
  if (Math.round(litres * scale) % Math.round(litreStep * scale) !== 0) {
    return litreStep === 1 ? 'Enter whole litres only (no decimals).' : `Use multiples of ${litreStep} L.`;
  }
  return '';
};

const WaterPurchaseCard = ({ options, onBuy, buying, focusOnMount = false }) => {
  const entitlement = options?.entitlement;
  const pricing = options?.pricing;
  const [litres, setLitres] = useState('');
  const [touched, setTouched] = useState(false);
  const inputRef = useRef(null);
  const cardRef = useRef(null);

  useEffect(() => {
    if (focusOnMount && options?.purchasesEnabled) {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inputRef.current?.focus();
    }
  }, [focusOnMount, options?.purchasesEnabled]);

  const error = validateLitres(litres, pricing);
  const showError = touched && error;
  const estimate = !error && pricing ? (Number(litres) * pricing.pricePerLitrePaise) / 100 : null;

  const submit = (event) => {
    event.preventDefault();
    setTouched(true);
    if (error || buying) return;
    onBuy(Number(litres));
  };

  return (
    <article className="card" id="buy-water" ref={cardRef}>
      <div className="card-header">
        <div>
          <h3 className="card-title">Buy additional water</h3>
          <p className="card-subtitle">
            Free allowance: {formatPreciseLitres(entitlement?.freeAllowanceLitres)} {periodLabel(entitlement?.period)}.
            {pricing ? ` Additional water costs ${formatCurrency(pricing.pricePerLitre)} per litre.` : ''} Water is
            credited only after the backend verifies the payment.
          </p>
        </div>
        <span className={`badge ${entitlement?.exhausted ? 'badge-danger' : 'badge-success'}`}>
          {entitlement?.exhausted ? 'Water delivery stopped' : 'Water available'}
        </span>
      </div>

      {entitlement ? (
        <div className="payment-summary-grid">
          <div>
            <span>Used {periodLabel(entitlement.period)}</span>
            <strong>{formatPreciseLitres(entitlement.consumedLitres)}</strong>
          </div>
          <div>
            <span>Free left</span>
            <strong>{formatPreciseLitres(entitlement.remainingFreeLitres)}</strong>
          </div>
          <div>
            <span>Purchased left</span>
            <strong>{formatPreciseLitres(entitlement.remainingPaidLitres)}</strong>
          </div>
          <div>
            <span>Total available</span>
            <strong>{formatPreciseLitres(entitlement.totalAvailableLitres)}</strong>
          </div>
        </div>
      ) : null}

      {entitlement?.overdrawnLitres > 0 ? (
        <div className="payment-summary-note">
          <Info size={16} />
          <span>
            {formatPreciseLitres(entitlement.overdrawnLitres)} was used beyond your balance before delivery stopped. It
            is deducted from your next purchase.
          </span>
        </div>
      ) : null}

      {!options?.pricingConfigured ? (
        <div className="demo-checkout-note">
          <Info size={16} />
          <span>Water purchases are not configured on the backend (WATER_PRICE_PER_LITRE_PAISE).</span>
        </div>
      ) : !options?.razorpayConfigured ? (
        <div className="demo-checkout-note">
          <Info size={16} />
          <span>Razorpay is not configured on the backend, so purchases are disabled.</span>
        </div>
      ) : (
        <form className="water-purchase-form" onSubmit={submit} noValidate>
          <label className="form-field" htmlFor="buy-litres">
            <span>Litres to buy</span>
            <input
              id="buy-litres"
              ref={inputRef}
              type="text"
              inputMode={pricing?.litreStep === 1 ? 'numeric' : 'decimal'}
              placeholder={`${pricing?.minLitres ?? 1}–${pricing?.maxLitres ?? 500}`}
              value={litres}
              onChange={(event) => setLitres(event.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={showError ? 'true' : 'false'}
              aria-describedby="buy-litres-help"
              disabled={buying}
            />
            <span id="buy-litres-help" className={showError ? 'field-error' : 'stat-hint'}>
              {showError || `${pricing?.minLitres ?? 1} to ${pricing?.maxLitres ?? 500} L${pricing?.litreStep === 1 ? ', whole litres' : ''}`}
            </span>
          </label>
          <div className="water-purchase-total" aria-live="polite">
            {estimate !== null ? `Amount: ${formatCurrency(estimate)}` : 'Amount: —'}
          </div>
          <button type="submit" className="btn btn-primary" disabled={buying || (touched && Boolean(error))}>
            {buying ? <Droplets size={17} /> : <ShoppingCart size={17} />}
            {buying ? 'Processing…' : estimate !== null ? `Pay ${formatCurrency(estimate)}` : 'Buy water'}
          </button>
        </form>
      )}
    </article>
  );
};

export default WaterPurchaseCard;
