import {
  type PlanPurchase,
  formatDate,
  formatMoney,
  isWaiting,
  refundText,
  refundTone,
  statusText,
} from '../model/refund';

interface PurchaseTableProps {
  purchases: PlanPurchase[];
  caption: string;
  empty: string;
  onPay: (purchase: PlanPurchase) => void;
}

/** One row per purchase: account id, plan, price, dates, the refund and where it stands; "Mark as paid" while waiting. */
export function PurchaseTable({ purchases, caption, empty, onPay }: Readonly<PurchaseTableProps>) {
  if (purchases.length === 0) return <p className="muted">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Account id</th>
            <th scope="col">Plan</th>
            <th scope="col">Price</th>
            <th scope="col">Bought</th>
            <th scope="col">Withdrawn</th>
            <th scope="col">Refund</th>
            <th scope="col">Refund status</th>
            <th scope="col">Paid on</th>
            <th scope="col">
              <span className="visually-hidden">Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {purchases.map((purchase) => (
            <tr key={purchase.id} data-testid="refund-row">
              <td>
                <code>{purchase.accountId}</code>
              </td>
              <td>
                <code>{purchase.planKey}</code> ({statusText(purchase.status)})
              </td>
              <td>{formatMoney(purchase.price)}</td>
              <td>{formatDate(purchase.concludedAt)}</td>
              <td>{formatDate(purchase.withdrawnAt)}</td>
              <td>{formatMoney(purchase.refund)}</td>
              <td>
                <span className={refundTone(purchase)}>{refundText(purchase)}</span>
              </td>
              <td>
                {formatDate(purchase.refundPaidAt)}
                {purchase.refundReference ? (
                  <>
                    {' '}
                    <code>{purchase.refundReference}</code>
                  </>
                ) : null}
              </td>
              <td>
                {isWaiting(purchase) ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      onPay(purchase);
                    }}
                  >
                    Mark as paid
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
