-- Pay a vendor by UPI. A vendor can add the UPI ID they take payments at; a customer with a
-- payment due on a booking then gets a link and a QR code that open their UPI app with the
-- vendor, the amount and the booking reference filled in. The money goes straight from the
-- customer's bank to the vendor's: Eventora never handles it and can't see it, so the customer
-- records the payment afterwards and the vendor confirms it, as before (docs/BOOKING_WORKFLOW.md).
-- (V7 is kept free for the planning tools, which are not part of this change.)

-- Stored in lower case (UPI IDs are not case-sensitive): name@handle, such as asha.decor@okhdfcbank.
-- Demo vendors never have one: anyone can sign in to a demo account, so a UPI ID put there could
-- send someone's real money to a stranger.
ALTER TABLE vendor_profiles
    ADD COLUMN upi_id VARCHAR(100),
    ADD CONSTRAINT ck_vendor_profiles_upi_id
        CHECK (upi_id ~ '^[a-z0-9][a-z0-9._-]{1,63}@[a-z0-9]{2,32}$'),
    ADD CONSTRAINT ck_vendor_profiles_upi_not_demo
        CHECK (upi_id IS NULL OR NOT is_demo);
