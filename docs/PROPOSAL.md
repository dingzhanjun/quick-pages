> Original product proposal that started this project, kept for reference. The implemented design is in `../PLAN.md`.

What you're describing is a **ZIP-to-Website Hosting Platform**: users upload a ZIP file containing a static website, and your service automatically publishes it to the internet and returns a unique public URL.

I think this is a very practical SaaS product. The technical implementation is relatively straightforward, and you can launch an MVP without building a traditional web-hosting infrastructure.

Let's design it.

# **1. Product concept**

**Upload your website**

Drag and drop a ZIP file

**my-website.zip**

index.html · CSS · JavaScript · Images

Automatic processing

Upload → Validate → Extract → Publish

**Your website is online!**

## **my-site.yourdomain.com**

Unique public URL

**Example user experience:**

1. User visits your website.
2. Uploads `my-website.zip`.
3. System checks the ZIP structure.
4. System extracts the files.
5. System publishes the website.
6. System returns a unique URL.
7. Anyone can visit that URL.

No FTP, no server configuration, no deployment knowledge required.

# **2. Recommended technical architecture**

My recommendation is to build this as a static website hosting service using object storage and a CDN.

## **System architecture**

**Frontend**

Next.js · Upload interface · Dashboard

**Backend API**

Authentication · Upload · Site management

**ZIP Processor**

Validation and extraction

**PostgreSQL**

Site metadata

**Cloudflare R2**

Extracted HTML, CSS, JS, images and other assets

**Cloudflare CDN / Worker**

Maps unique domains to stored websites and serves static files

**Public Website**

## **abc123.yourdomain.com**

### **Technology selection**

| Component             | Recommended technology                     |
| --------------------- | ------------------------------------------ |
| Frontend              | Next.js + TypeScript                       |
| Backend               | Next.js API or NestJS                      |
| Database              | PostgreSQL                                 |
| ZIP processing        | Node.js + yauzl or another safe ZIP parser |
| Storage               | Cloudflare R2                              |
| CDN                   | Cloudflare                                 |
| Dynamic routing       | Cloudflare Workers                         |
| Authentication        | Auth.js                                    |
| Background processing | Redis + BullMQ (when needed)               |
| Deployment            | Docker                                     |

You don't need Kubernetes or a complicated microservices architecture for the first version.

# **3. How unique URLs should work**

There are two possible approaches.

**Option A: Path-based URLs**

`yourdomain.com/sites/abc123/`

- Easy to implement.
- One domain.
- Simple routing.
- All websites share the same browser origin.

**Option B: Subdomain-based URLs (recommended)**

`abc123.yourdomain.com`

- Each website gets a unique hostname.
- Looks more professional.
- Easier to support custom domains later.
- Provides browser-origin isolation between different sites.

I recommend Option B.

You configure wildcard DNS:

`*.yourdomain.com`

When someone visits `abc123.yourdomain.com`, your Cloudflare Worker identifies `abc123`, looks up its storage location, and serves the corresponding `index.html`.

One important security detail: use a separate registrable domain for user-hosted websites, rather than hosting them under the same domain as your application. This helps protect your main application from untrusted uploaded content and cookies.

# **4. ZIP processing workflow**

This is the most important backend functionality.

Suppose someone uploads:

**my-website.zip**

index.html&#x20;

Required

css/

js/

images/

favicon.ico

Your backend should perform these steps:

1. Receive ZIP upload.
2. Check file extension and actual ZIP format.
3. Check compressed file size.
4. Inspect ZIP entries before extraction.
5. Reject path traversal entries such as `../../config`.
6. Prevent ZIP bombs by limiting expanded size and file count.
7. Locate `index.html` at the expected website root.
8. Extract files into a temporary isolated workspace.
9. Validate paths, file types and resource limits.
10. Upload extracted files to R2.
11. Create website metadata in PostgreSQL.
12. Return the public URL.

Example storage structure:

```
R2 Bucket
│
├── sites/
│   ├── abc123/
│   │   ├── index.html
│   │   ├── css/
│   │   ├── js/
│   │   └── images/
│   │
│   ├── def456/
│   │   ├── index.html
│   │   └── assets/
│   │
│   └── xyz789/
│       ├── index.html
│       └── images/
```

**Important:** Never execute uploaded server-side code. This product should host static files only. Also consider malware scanning, abusive content reporting, rate limits, and safe HTML delivery policies.

# **5. Database design**

You can start with three primary tables.

**users**

| Field      | Type      |
| ---------- | --------- |
| id         | UUID      |
| email      | VARCHAR   |
| created_at | TIMESTAMP |

**sites**

| Field             | Type      |
| ----------------- | --------- |
| id                | UUID      |
| user_id           | UUID      |
| slug              | VARCHAR   |
| original_filename | VARCHAR   |
| storage_prefix    | VARCHAR   |
| status            | VARCHAR   |
| total_size        | BIGINT    |
| file_count        | INTEGER   |
| created_at        | TIMESTAMP |
| expires_at        | TIMESTAMP |

**site_files** (optional for MVP)

| Field        | Type    |
| ------------ | ------- |
| id           | UUID    |
| site_id      | UUID    |
| file_path    | VARCHAR |
| content_type | VARCHAR |
| file_size    | BIGINT  |

You could initially skip `site_files` and let R2 handle the file structure.

# **6. MVP features**

I would deliberately keep the first version simple.

| Feature                      | MVP   |
| ---------------------------- | ----- |
| ZIP upload                   | Yes   |
| Automatic extraction         | Yes   |
| Require index.html           | Yes   |
| Unique public URL            | Yes   |
| CSS / JS / image support     | Yes   |
| HTTPS                        | Yes   |
| Multiple website uploads     | Yes   |
| Delete website               | Yes   |
| Website management dashboard | Yes   |
| Custom domains               | Later |
| Website password protection  | Later |
| Expiration settings          | Later |
| HTML editor                  | Later |
| Analytics                    | Later |

One additional feature worth considering: allow users to upload without registering an account, then optionally create an account to manage their websites. This reduces friction.

# **7. Business model**

You could offer a free tier to attract users.

An initial pricing hypothesis:

| Plan     | Price     | Limits                        |
| -------- | --------- | ----------------------------- |
| Free     | $0        | 3 sites, 100 MB per site      |
| Personal | $5/month  | 20 sites, 500 MB per site     |
| Pro      | $15/month | 100 sites, 2 GB per site      |
| Business | $39/month | Higher limits, custom domains |

These are proposed test prices, not validated market prices.

Potential customers:

- Developers sharing HTML prototypes.
- Designers showing website mockups.
- Students submitting HTML projects.
- Teachers sharing interactive learning materials.
- Businesses sharing campaign landing pages.
- AI users publishing websites generated by AI tools.
- People sharing static HTML reports and presentations.

I particularly like the AI-generated website use case: someone asks an AI to create a website, downloads the ZIP, uploads it to your service, and immediately gets a public link.

# **8. Important product decisions**

Before writing the development blueprint, I would settle four things.

**1. Target users**

Everyone (general-purpose website hosting)

Developers and designers

AI-generated websites and HTML projects

**2. Website access**

Public websites (anyone with URL can access)

Private websites (password protected)

Both

**3. Website lifetime**

Temporary hosting (24 hours / 7 days / 30 days)

Permanent hosting until deleted

Both

**4. Registration**

No account required

Account required

Both options

Finalize product decisions

**My overall recommendation:** Build this as a lightweight static hosting service, not a traditional web-hosting platform. Cloudflare R2 + Workers gives you a particularly attractive foundation because you can avoid managing web servers, disks, and bandwidth infrastructure yourself.
