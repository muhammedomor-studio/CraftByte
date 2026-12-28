# CraftByte

ডিজিটাল পণ্যের শপ: `https://omor.is-a.dev/CraftByte` (অ্যাডমিন: `/admin/`)

পেজগুলো GitHub Pages-এ, পেমেন্ট ও ডাউনলোড Cloudflare Worker-এ চলে।

## Secrets
সবগুলো বসবে **muhammedomor-studio/craftbyte** রিপোতে:
Settings → Secrets and variables → Actions → New repository secret

| Secret | মান | কোথায় পাবেন |
|---|---|---|
| `SETUP_TOKEN` | muhammedomor-studio-র classic token (`repo`, `workflow`) | GitHub → Settings → Developer settings → Tokens (classic) |
| `FILES_TOKEN` | gh-builder-android-এর classic token (`repo`) | ওই অ্যাকাউন্টে একই জায়গা |
| `CLOUDFLARE_API_TOKEN` | "Edit Cloudflare Workers" টেমপ্লেটের টোকেন | Cloudflare → My Profile → API Tokens |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID | Cloudflare → Workers & Pages |
| `BNPAY_API_KEY` | প্রজেক্টের API key | BNPay অ্যাডমিন |
| `BNPAY_WEBHOOK_SECRET` | প্রজেক্টের webhook secret | BNPay অ্যাডমিন |

## Firebase (একবার)
1. Authentication → Sign-in method → **Google** চালু করুন।
2. Authentication → Settings → Authorized domains → `omor.is-a.dev` যোগ করুন।
3. Firestore Database তৈরি করুন (না থাকলে)।
4. Project settings → Service accounts → **Generate new private key**। পুরো JSON ফাইলের লেখা `FIREBASE_SERVICE_ACCOUNT` Secret-এ বসান।

অর্ডার ও কুপন থাকে `cb_orders` ও `cb_coupons`-এ। শুধু সার্ভার এগুলো পড়ে-লেখে, তাই Firestore rules-এ `if true` রাখবেন না।

## BNPay প্রজেক্ট (একবার)
- Webhook URL: `https://craftbyte.muhammedomor-dev.workers.dev/webhook`
- Redirect domain: `omor.is-a.dev`
- Actions-এর Deploy রানের Summary-তে সঠিক Webhook URL দেখা যাবে।

## HTTPS (একবার)
`muhammedomor-studio.github.io` রিপো → Settings → Pages → **Enforce HTTPS** চালু করুন।

## চালু করা (একবার)
1. `craftbyte` নামে রিপো বানান (**Add a README** টিক দিন)।
2. উপরের ৬টি Secret বসান।
3. Add file → Create new file → `.github/workflows/setup.yml` → আলাদা দেওয়া `setup.yml`-এর লেখা পেস্ট → Commit।
4. Add file → Upload files → `CraftByte.zip` (zip না খুলে) → Commit।

এরপর Actions নিজেই zip খুলবে, প্রাইভেট রিপো `craftbyte-files` বানাবে এবং শপ ডিপ্লয় করবে।

## পরীক্ষা ও ব্যবহার
- `/admin/`-এ `SETUP_TOKEN`-এর মতো (muhammedomor-studio, `repo` + `workflow`) টোকেন দিয়ে ঢুকুন।
- "নমুনা পণ্য" চালু করে ১০ টাকায় পরীক্ষা করুন, তারপর মুছে দিন।
- পণ্যের ফাইল ও স্ক্রিনশট অ্যাডমিন থেকেই আপলোড করুন। ফাইল প্রাইভেট রিপোর `files` রিলিজে যায়।

## আপডেট
নতুন `CraftByte.zip` রিপোতে আপলোড করলেই আপডেট হবে। আপনার পণ্য, সেটিংস ও ছবি বদলাবে না।

## মনে রাখবেন
- টোকেন কাউকে পাঠাবেন না। মেয়াদ দিন, ফাঁস হলে Revoke করুন।
- শপের রিপোতে কখনো বিক্রির ফাইল রাখবেন না।
- প্রতিটি ফাইল ১০০ MB-এর মধ্যে রাখুন।
- যার কাছে পেইড অর্ডার আইডি আছে, সে ডাউনলোড করতে পারে।
