#!/usr/bin/env bash
# JiraniPoints smoke test: the demo flow as API calls. See docs/api/BUILDMAP.md §8.
# Usage: PW=<test password> B=<base url> [WAIT_CONFIRM=0 for the Prism mock] bash docs/api/smoke.sh
set -u
B=${B:-http://localhost:8081/api/v1}
PW=${PW:?set PW to any test password, 8+ characters}
uuid() { python3 -c 'import uuid;print(uuid.uuid4())'; }

# Merchant
T=$(curl -s -X POST $B/auth/register -H 'content-type: application/json' \
  -d '{"email":"demo+'$RANDOM'@jp.test","password":"'"$PW"'","business":{"name":"Kinyozi Fresh Cuts","category":"BARBERSHOP","location":"Ngara Rd, Nairobi"}}' | jq -r .token)
CMP=$(curl -s -X POST $B/campaigns -H "Authorization: Bearer $T" -H 'content-type: application/json' \
  -d '{"name":"10th cut free","earningRule":{"type":"PER_VISIT","value":1},"rewardThreshold":2,"rewardDescription":"One free haircut"}')
CODE=$(echo $CMP | jq -r .joinCode)

# Customer joins (no wallet)
J=$(curl -s -X POST $B/public/campaigns/$CODE/join -H "Idempotency-Key: $(uuid)" -H 'content-type: application/json' \
  -d '{"displayName":"Otieno","contact":{"type":"PHONE","value":"+2547'$(printf '%08d' $RANDOM$RANDOM | cut -c1-8)'"},"consent":true}')
CT=$(echo $J | jq -r .customerToken); CC=$(echo $J | jq -r .customer.customerCode)

# Staff: lookup → earn ×2 (queued) → redeem (points still in a batch) → wait → redeem → redeem again (must fail)
MEM=$(curl -s "$B/customers/lookup?code=$CC" -H "Authorization: Bearer $T" | jq -r '.memberships[0].membership.id')
redeem() { curl -s -X POST $B/loyalty/redeem -H "Authorization: Bearer $T" -H "Idempotency-Key: $(uuid)" \
  -H 'content-type: application/json' -d '{"membershipId":"'$MEM'"}'; }
for i in 1 2; do
  E=$(curl -s -X POST $B/loyalty/earn -H "Authorization: Bearer $T" -H "Idempotency-Key: $(uuid)" \
    -H 'content-type: application/json' -d '{"membershipId":"'$MEM'"}')
  echo $E | jq -c '{balance: .membership.balance, chain: .event.chainTx.status}'   # expect NOT_SUBMITTED
done

# Decision (b) + batches: the earns are queued, so the first redeem returns POINTS_CONFIRMING.
# Run the backend with a short BATCH_MAX_AGE_MINUTES (e.g. 2) so the batch goes out quickly; waits up to 5 minutes.
# Set WAIT_CONFIRM=0 against the Prism mock, which keeps no state.
redeem | jq -r .error.code   # expect POINTS_CONFIRMING
if [ "${WAIT_CONFIRM:-1}" = 1 ]; then
  for t in $(seq 1 60); do
    SP=$(curl -s "$B/customers/lookup?code=$CC" -H "Authorization: Bearer $T" | jq -r '.memberships[0].membership.balance.spendable')
    [ "$SP" -ge 2 ] 2>/dev/null && { echo "spendable: $SP"; break; }
    sleep 5
  done
fi
R=$(redeem); echo $R | jq -c '.membership.balance'
redeem | jq -r .error.code   # expect INSUFFICIENT_POINTS

# Chain status and views
curl -s $B/loyalty/events/$(echo $R | jq -r .event.id) -H "Authorization: Bearer $T" | jq -c .chainTx
curl -s $B/customer/me -H "X-Customer-Token: $CT" | jq -c '.memberships[0].membership.progress'
curl -s $B/customer/me/memberships/$MEM/holding -H "X-Customer-Token: $CT" | jq -c '{quantity, confirmedBalance, matchesLedger}'   # expect matchesLedger: true
curl -s $B/merchant/overview -H "Authorization: Bearer $T" | jq -c '{customerCount,pointsIssued,rewardsRedeemed,chain}'
