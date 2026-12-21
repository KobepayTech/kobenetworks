# KobeWiFi operator checkout

Keep this deployment private. The operator can request real payments for manually supplied access from Payments or Customer portal. The demo price editor, revenue figures and simulated access are isolated. Live TZS rates are defined in payments.mjs.

1. Configure a merchant-controlled public HTTPS callback receiver that accepts PalmPesa v2 POST notifications and returns HTTP 200. The private console cannot receive public webhooks. Use a dedicated trusted endpoint because notifications can contain customer information.
2. Set PALMPESA_CALLBACK_URL to the full receiver URL and PALMPESA_API_TOKEN as a server secret. Never put tokens in HTML, Git or browser storage. Redeploy after changing runtime settings if required.
3. Open Payments. Configured means both settings are present, not that merchant approval has been verified. Obtain payer consent before submitting. The provider sends real money requests.
4. The console polls recent pending orders while open. Check older orders manually using Check, including late completions after expiry. Only authenticated status responses matching order ID, transaction ID, amount and currency can mark a payment complete. Callback payloads never grant access. No automatic router provisioning is installed.
5. A SUBMITTING order without a provider ID is not automatically resubmitted. Reconcile by the original transaction ID in PalmPesa before making any new request. Verify the actual merchant beneficiary and settlement terms in its account before a real test. The console lists the latest 50 orders across branches.

Run node test.mjs with Node 24. Tests use a mock provider and in-memory SQLite. Run node scripts/build.mjs with the private deployment manifest and DB binding. Apply drizzle/0000_payments.sql through the hosting migration process.

Provider reference https://documentation.palmpesa.co.tz/
