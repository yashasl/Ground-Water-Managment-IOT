-- Remove the Razorpay webhook event store now that payments are verified
-- synchronously from the authenticated checkout callback.
DROP TABLE IF EXISTS webhook_events;
