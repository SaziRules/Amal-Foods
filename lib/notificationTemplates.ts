const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const LOCATION_DISPLAY: Record<string, string> = {
  durban: "Durban",
  pmb: "Pietermaritzburg",
  tongaat: "Tongaat",
  stanger: "Stanger",
};

export function formatCollectionDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-ZA", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

export function buildCollectionReminder({
  customerName,
  baseUrl,
  heroImage,
}: {
  customerName: string;
  baseUrl: string;
  heroImage?: string;
}): string {
  const name = esc(customerName);
  const hero = heroImage ?? `${baseUrl}/_next/image?url=${encodeURIComponent("/images/gallery/P64A3074.JPG")}&w=640&q=75`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;700;800&display=swap" rel="stylesheet"/>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { background: #0a0a0a; font-family: 'Montserrat', Arial, sans-serif; -webkit-font-smoothing: antialiased; }
</style>
</head>
<body bgcolor="#0a0a0a">
<div style="max-width:600px;margin:0 auto;background:#0a0a0a;">

  <!-- HEADER -->
  <div style="background:#0f0f0f;padding:20px 32px;border-bottom:1px solid rgba(255,255,255,0.06);">
    <img src="${baseUrl}/images/logo-dark.png" alt="Amal Foods" style="height:44px;width:auto;display:block;"/>
  </div>

  <!-- LABEL STRIP -->
  <div style="background:#B80013;padding:11px 32px;text-align:center;">
    <p style="color:#fff;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;margin:0;">Collection Slots Now Open</p>
  </div>

  <!-- HERO IMAGE -->
  <img src="${hero}" alt="" style="display:block;width:100%;height:280px;object-fit:cover;"/>

  <!-- CONTENT -->
  <div style="padding:44px 36px 36px;">
    <h1 style="color:#ffffff;font-size:24px;font-weight:800;line-height:1.3;letter-spacing:-0.02em;margin:0 0 20px;">Hi ${name}, your collection slot is ready to book.</h1>
    <p style="color:rgba(255,255,255,0.55);font-size:15px;line-height:1.85;margin:0 0 36px;">Your Amal Foods order is ready to be collected. Book your preferred date and time using the link below to secure your slot.</p>
    <a href="${baseUrl}/schedule" style="display:block;background:#B80013;color:#ffffff;text-align:center;font-size:13px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;text-decoration:none;padding:17px 0;">Book Collection Slot</a>
  </div>

  <!-- FOOTER -->
  <div style="border-top:1px solid rgba(255,255,255,0.06);padding:24px 36px;text-align:center;">
    <p style="color:rgba(255,255,255,0.2);font-size:11px;line-height:1.9;margin:0 0 6px;">Amal Foods &nbsp;·&nbsp; KZN &nbsp;·&nbsp; Cape Town &nbsp;·&nbsp; Johannesburg</p>
    <p style="color:rgba(255,255,255,0.12);font-size:10px;margin:0;">
      You're receiving this as a valued customer.
    </p>
  </div>

</div>
</body>
</html>`;
}

export function buildDateCorrection({
  customerName,
  orderNumber,
  location,
  collectionDate,
  timeSlot,
  baseUrl,
  heroImage,
}: {
  customerName: string;
  orderNumber: string;
  location: string;
  collectionDate: string;
  timeSlot: string;
  baseUrl: string;
  heroImage?: string;
}): string {
  const name = esc(customerName);
  const order = esc(orderNumber);
  const branch = esc(LOCATION_DISPLAY[location] ?? location);
  const date = esc(collectionDate);
  const slot = esc(timeSlot);
  const hero = heroImage ?? `${baseUrl}/_next/image?url=${encodeURIComponent("/images/gallery/P64A3074.JPG")}&w=640&q=75`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;700;800&display=swap" rel="stylesheet"/>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { background: #0a0a0a; font-family: 'Montserrat', Arial, sans-serif; -webkit-font-smoothing: antialiased; }
</style>
</head>
<body bgcolor="#0a0a0a">
<div style="max-width:600px;margin:0 auto;background:#0a0a0a;">

  <!-- HEADER -->
  <div style="background:#0f0f0f;padding:20px 32px;border-bottom:1px solid rgba(255,255,255,0.06);">
    <img src="${baseUrl}/images/logo-dark.png" alt="Amal Foods" style="height:44px;width:auto;display:block;"/>
  </div>

  <!-- LABEL STRIP -->
  <div style="background:#B80013;padding:11px 32px;text-align:center;">
    <p style="color:#fff;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;margin:0;">Corrected Collection Date</p>
  </div>

  <!-- HERO IMAGE -->
  <img src="${hero}" alt="" style="display:block;width:100%;height:280px;object-fit:cover;"/>

  <!-- CONTENT -->
  <div style="padding:44px 36px 36px;">
    <h1 style="color:#ffffff;font-size:24px;font-weight:800;line-height:1.3;letter-spacing:-0.02em;margin:0 0 20px;">Hi ${name}, a quick correction on your collection date.</h1>
    <p style="color:rgba(255,255,255,0.55);font-size:15px;line-height:1.85;margin:0 0 32px;">We recently sent you a collection booking confirmation for <strong style="color:#fff;">${order}</strong>. Due to a timezone issue in our booking system, that email showed a date one day earlier than you actually chose. We are so sorry for the confusion.</p>

    <!-- ORDER DETAILS TABLE -->
    <p style="color:rgba(255,255,255,0.35);font-size:11px;letter-spacing:0.14em;text-transform:uppercase;margin:0 0 14px;">Your correct collection details</p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 36px;">
      <tr style="border-bottom:1px solid rgba(255,255,255,0.06);">
        <td style="padding:12px 0;color:rgba(255,255,255,0.35);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;width:40%;">Order</td>
        <td style="padding:12px 0;color:#ffffff;font-size:14px;font-weight:600;">${order}</td>
      </tr>
      <tr style="border-bottom:1px solid rgba(255,255,255,0.06);">
        <td style="padding:12px 0;color:rgba(255,255,255,0.35);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">Location</td>
        <td style="padding:12px 0;color:#ffffff;font-size:14px;font-weight:600;">${branch}</td>
      </tr>
      <tr style="border-bottom:1px solid rgba(255,255,255,0.06);">
        <td style="padding:12px 0;color:rgba(255,255,255,0.35);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">Date</td>
        <td style="padding:12px 0;color:#ffffff;font-size:14px;font-weight:600;">${date}</td>
      </tr>
      <tr>
        <td style="padding:12px 0;color:rgba(255,255,255,0.35);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">Time</td>
        <td style="padding:12px 0;color:#ffffff;font-size:14px;font-weight:600;">${slot}</td>
      </tr>
    </table>

    <p style="color:rgba(255,255,255,0.55);font-size:14px;line-height:1.75;margin:0 0 14px;">Please make a note of the corrected date above, and bring your order number and proof of payment when collecting.</p>
    <p style="color:rgba(255,255,255,0.4);font-size:13px;line-height:1.75;margin:0;">If you have any questions, contact us at <a href="mailto:orders@amalfoods.co.za" style="color:#B80013;text-decoration:none;">orders@amalfoods.co.za</a> or <strong style="color:rgba(255,255,255,0.65);">031 303 7786</strong>.</p>
  </div>

  <!-- FOOTER -->
  <div style="border-top:1px solid rgba(255,255,255,0.06);padding:24px 36px;text-align:center;">
    <p style="color:rgba(255,255,255,0.2);font-size:11px;line-height:1.9;margin:0 0 6px;">Amal Foods &nbsp;·&nbsp; KZN &nbsp;·&nbsp; Cape Town &nbsp;·&nbsp; Johannesburg</p>
    <p style="color:rgba(255,255,255,0.12);font-size:10px;margin:0;">
      You're receiving this as a valued customer.
    </p>
  </div>

</div>
</body>
</html>`;
}

export function buildOrderReady({
  customerName,
  orderNumber,
  location,
  baseUrl,
  heroImage,
}: {
  customerName: string;
  orderNumber: string;
  location: string;
  baseUrl: string;
  heroImage?: string;
}): string {
  const name = esc(customerName);
  const order = esc(orderNumber);
  const branch = esc(LOCATION_DISPLAY[location] ?? location);
  const hero = heroImage ?? `${baseUrl}/_next/image?url=${encodeURIComponent("/images/gallery/P64A3148.JPG")}&w=640&q=75`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;700;800&display=swap" rel="stylesheet"/>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { background: #0a0a0a; font-family: 'Montserrat', Arial, sans-serif; -webkit-font-smoothing: antialiased; }
</style>
</head>
<body bgcolor="#0a0a0a">
<div style="max-width:600px;margin:0 auto;background:#0a0a0a;">

  <!-- HEADER -->
  <div style="background:#0f0f0f;padding:20px 32px;border-bottom:1px solid rgba(255,255,255,0.06);">
    <img src="${baseUrl}/images/logo-dark.png" alt="Amal Foods" style="height:44px;width:auto;display:block;"/>
  </div>

  <!-- LABEL STRIP -->
  <div style="background:#166534;padding:11px 32px;text-align:center;">
    <p style="color:#fff;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;margin:0;">Order Ready for Collection</p>
  </div>

  <!-- HERO IMAGE -->
  <img src="${hero}" alt="" style="display:block;width:100%;height:280px;object-fit:cover;"/>

  <!-- CONTENT -->
  <div style="padding:44px 36px 36px;">
    <h1 style="color:#ffffff;font-size:24px;font-weight:800;line-height:1.3;letter-spacing:-0.02em;margin:0 0 20px;">Hi ${name}, your order is ready.</h1>
    <p style="color:rgba(255,255,255,0.55);font-size:15px;line-height:1.85;margin:0 0 32px;">Great news! Your Amal Foods order has been packed and is ready for collection. Please collect during our regular operating hours.</p>

    <!-- ORDER DETAILS TABLE -->
    <table style="width:100%;border-collapse:collapse;margin:0 0 36px;">
      <tr style="border-bottom:1px solid rgba(255,255,255,0.06);">
        <td style="padding:12px 0;color:rgba(255,255,255,0.35);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;width:40%;">Order</td>
        <td style="padding:12px 0;color:#ffffff;font-size:14px;font-weight:600;">${order}</td>
      </tr>
      <tr>
        <td style="padding:12px 0;color:rgba(255,255,255,0.35);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">Branch</td>
        <td style="padding:12px 0;color:#ffffff;font-size:14px;font-weight:600;">${branch}</td>
      </tr>
    </table>

    <a href="${baseUrl}/schedule" style="display:block;background:#B80013;color:#ffffff;text-align:center;font-size:13px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;text-decoration:none;padding:17px 0;">View Collection Schedule</a>
  </div>

  <!-- FOOTER -->
  <div style="border-top:1px solid rgba(255,255,255,0.06);padding:24px 36px;text-align:center;">
    <p style="color:rgba(255,255,255,0.2);font-size:11px;line-height:1.9;margin:0 0 6px;">Amal Foods &nbsp;·&nbsp; KZN &nbsp;·&nbsp; Cape Town &nbsp;·&nbsp; Johannesburg</p>
    <p style="color:rgba(255,255,255,0.12);font-size:10px;margin:0;">
      You're receiving this as a valued customer.
    </p>
  </div>

</div>
</body>
</html>`;
}
