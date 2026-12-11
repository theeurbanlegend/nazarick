#!/usr/bin/env bash
# JiraniPoints smoke test: the demo flow as API calls. See docs/api/BUILDMAP.md §8.
# Usage: PW=<test password> B=<base url> [WAIT_CONFIRM=0 for the Prism mock] bash docs/api/smoke.sh
set -u
B=${B:-http://localhost:3000/api/v1}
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

# Staff: lookup → earn ×2 → wait for confirmation → redeem → redeem again (must fail)
MEM=$(curl -s "$B/customers/lookup?code=$CC" -H "Authorization: Bearer $T" | jq -r '.memberships[0].membership.id')
EARNS=""
for i in 1 2; do
  E=$(curl -s -X POST $B/loyalty/earn -H "Authorization: Bearer $T" -H "Idempotency-Key: $(uuid)" \
    -H 'content-type: application/json' -d '{"membershipId":"'$MEM'"}')
  echo $E | jq -c '{balance: .membership.balance, chain: .event.chainTx.status}'
  EARNS="$EARNS $(echo $E | jq -r .event.id)"
done

# Decision (b): earned points are spendable only once confirmed. Wait for both earns (max ~2 min).
# Set WAIT_CONFIRM=0 against the Prism mock, which keeps no state.
if [ "${WAIT_CONFIRM:-1}" = 1 ]; then
  for ID in $EARNS; do
    for t in $(seq 1 24); do
      S=$(curl -s $B/loyalty/events/$ID -H "Authorization: Bearer $T" | jq -r .chainTx.status)
      [ "$S" = CONFIRMED ] && { echo "earn $ID: CONFIRMED"; break; }
      [ "$S" = FAILED ] && { echo "earn $ID: FAILED"; exit 1; }
      sleep 5
    done
  done
fi
R=$(curl -s -X POST $B/loyalty/redeem -H "Authorization: Bearer $T" -H "Idempotency-Key: $(uuid)" \
  -H 'content-type: application/json' -d '{"membershipId":"'$MEM'"}'); echo $R | jq -c '.membership.balance'
curl -s -X POST $B/loyalty/redeem -H "Authorization: Bearer $T" -H "Idempotency-Key: $(uuid)" \
  -H 'content-type: application/json' -d '{"membershipId":"'$MEM'"}' | jq -r .error.code   # expect INSUFFICIENT_POINTS

# Chain status and views
curl -s $B/loyalty/events/$(echo $R | jq -r .event.id) -H "Authorization: Bearer $T" | jq -c .chainTx
curl -s $B/customer/me -H "X-Customer-Token: $CT" | jq -c '.memberships[0].membership.progress'
curl -s $B/merchant/overview -H "Authorization: Bearer $T" | jq -c '{customerCount,pointsIssued,rewardsRedeemed,chain}'
