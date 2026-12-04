# Payment Flow

The canonical Razorpay integration documentation is maintained in
[razorpay-integration.md](./razorpay-integration.md).

The high-level flow is:

1. The backend reads an unpaid penalty from SQLite and calculates the amount.
2. The backend creates and stores a Razorpay test-mode order.
3. The frontend opens Razorpay Checkout with the public key and order ID.
4. The backend verifies the Checkout signature and the captured gateway payment.
5. The payment and only its linked penalty are updated in one transaction.
6. The backend re-checks all remaining unpaid penalties before authorizing or
   restricting the household pump.

Payment confirmation is synchronous. No webhook is configured, so a browser
closed before verification, a failed payment, or a refund may require manual
reconciliation.

The frontend amount and payment status are never trusted. Live mode remains
blocked until explicitly approved.
