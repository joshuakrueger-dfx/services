# The domain of the wallet's own Lightning addresses in the Full-Stack test (WALLET_LIGHTNING_ADDRESS_DOMAIN of
# wallet-api): what a deployment does in front of wallet-api (docs/lightning-address.md, L2), maps
# /.well-known/lnurlp/<username> to wallet-api's /v1/wallet/lnurlp/<username> and passes the invoice callback on.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
