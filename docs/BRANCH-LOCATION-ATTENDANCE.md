# Branch location attendance

## Enable it

1. Back up the intended database and apply the checked-in Prisma migrations from `server/` with `npm run prisma:generate` and `npm run prisma:deploy`. Deploy the updated API and frontend together.
2. Sign in as the proprietor and open **Branches → Attendance locations**. Select each active branch, set its centre using **Use my current location** while at the office or enter latitude and longitude, choose a radius from 50 to 1,000 metres, and save. Start with 100 metres and test on staff devices.
3. Staff must allow location access on the HTTPS site. Their assigned branch must have a location configured. On a scheduled work day, a verified sign-in at the branch automatically starts attendance. Leaving the branch geofence ends the location session and checks attendance out at the last verified time.

The proprietor can sign in from anywhere to manage branches. Attendance check-in still requires the proprietor's assigned branch location. Saving a branch location invalidates existing staff sessions for that branch.

The map in **Attendance locations** supports address and landmark searches, pin placement and dragging, zoom, and a preview of the allowed radius. Search results can be approximate. Check the pin against the office before saving.

The default map uses OpenStreetMap. Pan to the office area and select **Find landmarks near map centre** to load named places within 1.5 km through Overpass. Filter the categories, select a marker or list entry, and use it as a starting pin. Adjust the pin to the actual office entrance before saving. Results depend on mapped data and are limited to 300 places. The public Overpass service can be busy and has usage limits. Set `VITE_OVERPASS_URL` to use another compatible instance if needed. The public services are provided without a service guarantee.

To use Google Maps instead, create a Google Cloud project with billing enabled and enable **Maps JavaScript API** and **Places API (New)**. Create a browser API key restricted to your website's HTTP referrers and those APIs. Set `VITE_MAP_PROVIDER=google` and `VITE_GOOGLE_MAPS_API_KEY` in `client/.env` for local development and in the Render frontend environment for deployment. Include `http://localhost:5173/*` and your frontend HTTPS domain in the key's allowed referrers as appropriate. Restart Vite or rebuild the frontend after changing the value. Optionally set `VITE_GOOGLE_MAPS_MAP_ID` to your Google Maps JavaScript map ID for production.

Google Maps and place search require internet access and may incur usage charges. If the key is missing or Google rejects the map configuration, the page offers OpenStreetMap as a fallback. Coordinates can also be entered manually.

## Leaving and returning

The browser monitors location while staff are signed in and sends periodic verification to the API. A confirmed position outside the branch radius ends the session immediately. Temporary GPS or network failures are retried; if no position can be verified for 60 seconds, the session ends. An open attendance record is checked out at the last verified time and flagged for review. On returning, staff sign in again and the interrupted record resumes automatically; time away is excluded from duty time. An ongoing scheduled break remains paused until the employee ends it after the required two hours. Review flagged records in the team attendance screen and record a reason for corrections.

Browsers may suspend location updates in the background. The API rejects protected requests after 90 seconds without verification as a final safeguard. GPS can be inaccurate indoors and browser coordinates can be spoofed. Test the radius on real devices and use an additional managed-device or network control if stronger proof of presence is required. Raw staff coordinates are not stored by this feature.

For local testing, open **Local location testing** on the sign-in screen. Enter a simulated latitude and longitude and select **Use test location**. The simulator reports 10 m accuracy and applies to the current browser tab. Change the coordinates in the signed-in workspace to simulate leaving the branch, or select **Use device location** to restore real GPS. This control is available only in the local Vite development app with a local API address. Use a development database for these checks. All environments accept a reported GPS accuracy of up to 250 metres, limited further by a smaller branch radius. The reported position must still be inside the branch radius. Verify real device accuracy separately at the office.

## Unattended session cleanup

The API enforces the 90-second limit on requests even without a scheduler. To close abandoned attendance records when browsers are shut down, configure the included GitHub Actions workflow:

- Generate a random secret of at least 32 characters and set `LOCATION_CRON_SECRET` in the API environment and as a GitHub Actions repository secret.
- Set repository variables `SCTC_API_URL` to the HTTPS API origin and `SCTC_LOCATION_EXPIRY_ENABLED` to `true`.
- Run **Expire unattended location sessions** manually once from GitHub Actions and check its result. The scheduled run is every five minutes, subject to GitHub scheduling delays.
