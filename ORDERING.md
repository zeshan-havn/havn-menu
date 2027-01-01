# City ordering weeks

The city menu URL is stable for incoming texts, quiz signups and ads. Havn OS
selects the delivery Sunday and matching published catalog. The weekly build
must include both the next release and the preserved previous snapshot, with
their own photos, until all cities advance. Check both snapshots before
replacing them. Keep the previous week available to cities still selling it.

In Havn OS, stage the city menu in Settings. Once the exact public release
and city menu agree, choose the city in Comms → Welcome and switch to the
displayed Sunday. Agents use the same action, `switch_order_week`, with
the city, target Sunday and owner's instruction. A weekly kitchen preview
does not change incoming orders.

DMV and SoCal retain their HQ operational holds, attribution and SMS offers.
Each route also checks its own Havn OS catalog and delivery date, including
while the other region is still on the previous menu. Other cities use the OS
adapter in cities.js. Pages recheck on focus and every 30 seconds. A changed
week clears old selections. Date-fixed archives are unchanged.

Run `node qa/cities/order-week.mjs /path/to/havn-os-next` for the isolated
Chrome checks. Set PW_CHROMIUM_PATH if needed. No external sends or writes.
