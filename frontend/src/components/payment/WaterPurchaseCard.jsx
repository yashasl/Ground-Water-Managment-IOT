import { Droplets, Info, ShoppingCart } from 'lucide-react';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatPreciseLitres } from '../../utils/formatWater';

const periodLabel = (period) => (period === 'daily' ? 'today' : period === 'monthly' ? 'this month' : 'in total');

const WaterPurchaseCard = ({ options, onBuy, buyingPackId }) => {
  const entitlement = options?.entitlement;
  const packs = options?.packs || [];

  return (
    <article className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Additional water</h3>
          <p className="card-subtitle">
            Free allowance: {formatPreciseLitres(entitlement?.freeAllowanceLitres)} {periodLabel(entitlement?.period)}.
            Purchased water is credited only after the backend verifies the payment.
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
        </div>
      ) : null}

      {entitlement?.overdrawnLitres > 0 ? (
        <div className="payment-summary-note">
          <Info size={16} />
          <span>
            {formatPreciseLitres(entitlement.overdrawnLitres)} was used beyond the free allowance before delivery
            stopped. It is deducted from the next purchase.
          </span>
        </div>
      ) : null}

      {!options?.packsConfigured ? (
        <div className="demo-checkout-note">
          <Info size={16} />
          <span>
            Additional-water packs and prices have not been configured yet. The administrator must set WATER_PACKS on
            the backend before water can be purchased.
          </span>
        </div>
      ) : !options?.razorpayConfigured ? (
        <div className="demo-checkout-note">
          <Info size={16} />
          <span>Razorpay is not configured on the backend, so purchases are disabled.</span>
        </div>
      ) : (
        <div className="water-pack-list">
          {packs.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className="btn btn-primary"
              onClick={() => onBuy(pack)}
              disabled={Boolean(buyingPackId)}
            >
              {buyingPackId === pack.id ? <Droplets size={17} /> : <ShoppingCart size={17} />}
              {buyingPackId === pack.id
                ? 'Processing...'
                : `Buy ${pack.label} — ${formatCurrency(pack.pricePaise / 100)}`}
            </button>
          ))}
        </div>
      )}
    </article>
  );
};

export default WaterPurchaseCard;
