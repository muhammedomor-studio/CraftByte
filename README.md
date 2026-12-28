# CraftByte

ডিজিটাল পণ্যের শপ। লিংক: `https://craftbyte.muhammedomor-dev.workers.dev`
অ্যাডমিন: `/admin/`

## চালু করার ধাপ

### ১. দুটি রিপো
- `muhammedomor-studio/craftbyte`: এই প্রজেক্ট (ব্রাঞ্চ `main`)
- `gh-builder-android/craftbyte-files`: **Private**, শুধু বিক্রির ফাইল। পরীক্ষার জন্য `sample.txt` নামে একটি ফাইল রাখুন।

### ২. ফাইল আপলোড
zip খুলে `craftbyte` ফোল্ডারের **ভেতরের** সব কিছু রিপোতে আপলোড করুন।
`.github` ফোল্ডার ফোনে লুকানো থাকতে পারে। সেক্ষেত্রে GitHub-এ **Add file → Create new file** চেপে নাম দিন `.github/workflows/deploy.yml`, তারপর ওই ফাইলের লেখা পেস্ট করুন।

### ৩. BNPay প্রজেক্ট
BNPay অ্যাডমিনে নতুন প্রজেক্ট বানান:
- Webhook URL: `https://craftbyte.muhammedomor-dev.workers.dev/webhook`
- Redirect domain: `craftbyte.muhammedomor-dev.workers.dev`

### ৪. Secrets
রিপো → Settings → Secrets and variables → Actions → **Secrets**

| নাম | কী দেবেন |
|---|---|
| `CLOUDFLARE_API_TOKEN` | "Edit Cloudflare Workers" টেমপ্লেটের টোকেন |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare অ্যাকাউন্ট আইডি |
| `BNPAY_API_KEY` | BNPay প্রজেক্টের API key |
| `BNPAY_WEBHOOK_SECRET` | BNPay প্রজেক্টের webhook secret |
| `FILES_TOKEN` | **gh-builder-android** অ্যাকাউন্টের classic token (`repo`) |

ঐচ্ছিক **Variables**: `WORKER_NAME`, `FILES_REPO`, `BNPAY_URL`, `SITE_URL` (কাস্টম ডোমেইন)।

### ৫. ডিপ্লয়
Actions → Deploy → **Run workflow**

### ৬. অ্যাডমিন ও পেমেন্ট পরীক্ষা
`/admin/` খুলে **muhammedomor-studio** অ্যাকাউন্টের classic token (`repo` + `workflow`) দিন।
টোকেনটি কোডে বা রিপোতে সেভ হয় না। ট্যাব বন্ধ করলে আবার দিতে হয়।

"নমুনা পণ্য" লুকানো আছে। "শপে দেখাবে" চালু করে ১০ টাকায় পরীক্ষা করুন, তারপর মুছে দিন।

## পণ্য যোগ করা
1. প্রাইভেট রিপোতে ফাইল আপলোড করুন।
2. অ্যাডমিনে "নতুন পণ্য" → তথ্য, ছবি, ফাইলের নাম → সেভ।
3. ১-২ মিনিটে শপে চলে আসবে।

## যা মনে রাখবেন
- এই রিপোর ছবি ও পণ্যের তথ্য শপে সবাই দেখতে পায়। বিক্রির ফাইল কখনো এখানে রাখবেন না।
- প্রতিটি ফাইল ১০০ MB-এর মধ্যে রাখুন।
- যার কাছে পেইড অর্ডার আইডি আছে সে ডাউনলোড করতে পারে।
- টোকেন কাউকে পাঠাবেন না। মেয়াদ দিন, ফাঁস হলে সাথে সাথে Revoke করুন।
- টোকেনের মেয়াদ শেষ হলে নতুন টোকেন Secrets-এ বসিয়ে আবার Deploy চালান।
