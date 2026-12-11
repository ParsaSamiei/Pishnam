# Pishnam — Database Schema

## Stack

- **PostgreSQL** + **Prisma ORM**, running in Docker alongside the Next.js app.
- Content volume is small (dozens of items per type) — no need for a separate search engine;
  Postgres full-text search (`tsvector`) is sufficient if/when search is added.
- No payments, no user progress-tracking in v1 — schema intentionally excludes those.

## Prisma schema (draft)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Locale {
  fa
  en
}

enum Tier {
  ELEMENTARY   // ابتدایی
  MIDDLE       // متوسطه اول
  HIGH_SCHOOL  // متوسطه دوم
  COMPETITIVE  // پیشرفته / تیم مسابقات
}

enum LeadType {
  ENROLL
  CLASS_SEAT
  SPONSOR
  SCHOOL
  JOB_APPLICATION
  GENERAL_CONTACT
}

enum LeadStatus {
  NEW
  CONTACTED
  CLOSED
}

enum DownloadCategory {
  // SOFTWARE used to live here; it now has its own SoftwareProduct/
  // SoftwareRelease models below (see there for why).
  // POSTERS moved to CompetitionPoster under Competition → League → PosterCategory.
  DATASHEETS            // leftover flat rows; public pages now use DatasheetPart
  BOOKS                 // کتاب و منابع آموزشی
  COMPONENT_LIBRARIES   // کتابخانه قطعات CAD (merges former SolidWorks/Altium categories)
}

enum ResourceSource {
  HOSTED    // file uploaded to Pishnam's own storage
  EXTERNAL  // link out to a third-party site (e.g. official tool page)
}

enum SoftwarePlatform {
  WINDOWS
  MACOS
  LINUX
  WEB
  ANDROID
  IOS
  OTHER
}

// Every content model with FA/EN text uses either:
//  (a) parallel fields (titleFa/titleEn) for simple models, or
//  (b) a Translation join table for rich-text-heavy models.
// See i18n doc for rationale. Course/Article use (b); simpler models use (a).

model Course {
  id            String    @id @default(cuid())
  slug          String    @unique
  tier          Tier
  topicTags     String[]  // ["electronics","rescue-line", ...]
  coverImage    String
  order         Int       @default(0)
  active        Boolean   @default(true)
  translations  CourseTranslation[]
  classSessions ClassSession[]
  achievements  Achievement[] @relation("CourseAchievements")
  documents     CourseDocument[]
  images        CourseImage[]
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
}

model CourseTranslation {
  id               String   @id @default(cuid())
  course           Course   @relation(fields: [courseId], references: [id])
  courseId         String
  locale           Locale
  title            String
  excerpt          String
  body             String  // rich text (stored as HTML or MDX string)
  prerequisites    String?
  pastResults      String?  // optional narrative of past years' results
  learningOutcomes String[] @default([]) // what students will achieve

  @@unique([courseId, locale])
}

model CourseDocument {
  id            String         @id @default(cuid())
  course        Course         @relation(fields: [courseId], references: [id], onDelete: Cascade)
  courseId      String
  titleFa       String
  titleEn       String
  descriptionFa String?
  descriptionEn String?
  source        ResourceSource @default(HOSTED)
  fileUrl       String
  fileSizeBytes Int?
  order         Int            @default(0)
  active        Boolean        @default(true)
  createdAt     DateTime       @default(now())
}

model CourseImage {
  id        String   @id @default(cuid())
  course    Course   @relation(fields: [courseId], references: [id], onDelete: Cascade)
  courseId  String
  image     String
  captionFa String?
  captionEn String?
  order     Int      @default(0)
  active    Boolean  @default(true)
  createdAt DateTime @default(now())
}

model ClassSession { // confirmed for v1
  id        String   @id @default(cuid())
  course    Course   @relation(fields: [courseId], references: [id])
  courseId  String
  weekday   Int      // 0-6
  startTime String   // "16:00"
  endTime   String
  location  String
  capacityNote String?
  active    Boolean  @default(true)
}

model AchievementTag {
  id            String        @id @default(cuid())
  slug          String        @unique
  nameFa        String
  nameEn        String
  order         Int           @default(0)
  active        Boolean       @default(true)
  achievements  Achievement[]
  createdAt     DateTime      @default(now())
  updatedAt     DateTime      @updatedAt
}

model Achievement {
  id            String         @id @default(cuid())
  titleFa       String
  titleEn       String
  competition   String         // e.g. "RoboCup"
  year          Int
  result        String         // e.g. "1st place, Rescue Line"
  photo         String
  tag           AchievementTag @relation(fields: [tagId], references: [id])
  tagId         String
  courses       Course[]       @relation("CourseAchievements")
  featured      Boolean        @default(false)
  createdAt     DateTime       @default(now())
}

model TeamMember {
  id       String  @id @default(cuid())
  nameFa   String
  nameEn   String
  roleFa   String
  roleEn   String
  photo    String
  bioFa    String?
  bioEn    String?
  order    Int     @default(0)
}

model Faq {
  id         String @id @default(cuid())
  category   String
  questionFa String
  questionEn String
  answerFa   String
  answerEn   String
  order      Int    @default(0)
}

model License {
  id            String   @id @default(cuid())
  titleFa       String
  titleEn       String
  issuerFa      String?
  issuerEn      String?
  year          Int?
  image         String   // certificate scan
  descriptionFa String?
  descriptionEn String?
  order         Int      @default(0)
  active        Boolean  @default(true)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
}

model VideoEntry {
  id          String   @id @default(cuid())
  titleFa     String
  titleEn     String
  aparatUrl   String
  thumbnail   String?
  tierTags    Tier[]
  topicTags   String[]
  publishedAt DateTime
}

model DownloadResource {
  id            String           @id @default(cuid())
  category      DownloadCategory
  source        ResourceSource   // HOSTED or EXTERNAL — set per resource, both allowed
  cadTool       String?          // e.g. "SolidWorks" | "Altium" — only used for
                                  // COMPONENT_LIBRARIES category, replaces old separate categories
  titleFa       String
  titleEn       String
  descriptionFa String?
  descriptionEn String?
  fileUrl       String           // hosted file path OR external URL, per `source`
  fileSizeBytes Int?             // only relevant when source = HOSTED
  createdAt     DateTime         @default(now())
}

// Competition posters used to be flat DownloadResource rows (category =
// POSTERS). They now follow Competition → League → PosterCategory →
// CompetitionPoster so admins can manage categories per competition and
// league, and the public /downloads/posters page can group accordingly.
model Competition {
  id      String  @id @default(cuid())
  slug    String  @unique
  titleFa String
  titleEn String
  year    Int?
  order   Int     @default(0)
  active  Boolean @default(true)
  leagues League[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model League {
  id            String      @id @default(cuid())
  competition   Competition @relation(fields: [competitionId], references: [id], onDelete: Cascade)
  competitionId String
  slug          String
  titleFa       String
  titleEn       String
  order         Int         @default(0)
  active        Boolean     @default(true)
  categories    PosterCategory[]
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  @@unique([competitionId, slug])
}

model PosterCategory {
  id       String @id @default(cuid())
  league   League @relation(fields: [leagueId], references: [id], onDelete: Cascade)
  leagueId String
  slug     String
  titleFa  String
  titleEn  String
  order    Int    @default(0)
  active   Boolean @default(true)
  posters  CompetitionPoster[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([leagueId, slug])
}

model CompetitionPoster {
  id            String         @id @default(cuid())
  category      PosterCategory @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  categoryId    String
  titleFa       String
  titleEn       String
  descriptionFa String?
  descriptionEn String?
  previewImage  String
  source        ResourceSource
  fileUrl       String
  fileSizeBytes Int?
  order         Int            @default(0)
  active        Boolean        @default(true)
  createdAt     DateTime       @default(now())
  updatedAt     DateTime       @updatedAt
}

// A single app or plugin in the download center (e.g. "mBlock", "Arduino IDE
// driver pack") — gets its own public page at /downloads/software/[slug].
// Split out of DownloadResource because one flat row can't hold both a
// picture and several platform-specific files under the same product.
model SoftwareProduct {
  id            String   @id @default(cuid())
  slug          String   @unique
  image         String   // admin-uploaded cover picture, shown on the grid and the product page
  titleFa       String
  titleEn       String
  descriptionFa String?
  descriptionEn String?
  order         Int      @default(0)
  active        Boolean  @default(true)
  releases      SoftwareRelease[]
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
}

// One downloadable file or link for a SoftwareProduct, scoped to a specific
// platform/version — e.g. "Windows, v2.3.1" and "macOS, v2.3.1" are two rows
// under the same product, each with its own file/link and notes.
model SoftwareRelease {
  id            String           @id @default(cuid())
  product       SoftwareProduct  @relation(fields: [productId], references: [id], onDelete: Cascade)
  productId     String
  platform      SoftwarePlatform
  versionLabel  String           // e.g. "v2.3.1", "Build 114"
  source        ResourceSource   // same HOSTED/EXTERNAL convention as DownloadResource
  fileUrl       String
  fileSizeBytes Int?
  notesFa       String?          // requirements, changelog, install notes for this specific release
  notesEn       String?
  order         Int              @default(0)
  createdAt     DateTime         @default(now())
}

// A hardware part or part-family in Datasheets & Docs (e.g. "LCD", "SRF05").
// Public: /downloads/datasheets, /downloads/datasheets/[slug],
// /downloads/datasheets/[slug]/[variant]. A part with no children is a
// stand-alone module (full content on its own page). A part with children
// is a family; each variant has its own content page. Nesting is two levels.
model DatasheetPart {
  id       String  @id @default(cuid())
  slug     String
  parentId String?
  parent   DatasheetPart?  @relation("DatasheetTree", fields: [parentId], references: [id], onDelete: Cascade)
  children DatasheetPart[] @relation("DatasheetTree")
  image     String
  titleFa   String
  titleEn   String
  excerptFa String?
  excerptEn String?
  bodyFa    String? // rich text HTML
  bodyEn    String?
  order     Int     @default(0)
  active    Boolean @default(true)
  documents   DatasheetDocument[]
  videos      DatasheetVideo[]
  images      DatasheetImage[]
  codeSamples DatasheetCodeSample[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model DatasheetDocument {
  id            String         @id @default(cuid())
  part          DatasheetPart  @relation(fields: [partId], references: [id], onDelete: Cascade)
  partId        String
  titleFa       String
  titleEn       String
  descriptionFa String?
  descriptionEn String?
  source        ResourceSource
  fileUrl       String
  fileSizeBytes Int?
  order         Int            @default(0)
  active        Boolean        @default(true)
  createdAt     DateTime       @default(now())
}

model DatasheetVideo {
  id          String        @id @default(cuid())
  part        DatasheetPart @relation(fields: [partId], references: [id], onDelete: Cascade)
  partId      String
  titleFa     String
  titleEn     String
  aparatUrl   String?
  hostedVideo String?
  thumbnail   String?
  order       Int           @default(0)
  active      Boolean       @default(true)
  createdAt   DateTime      @default(now())
}

model DatasheetImage {
  id        String        @id @default(cuid())
  part      DatasheetPart @relation(fields: [partId], references: [id], onDelete: Cascade)
  partId    String
  image     String
  captionFa String?
  captionEn String?
  order     Int           @default(0)
  active    Boolean       @default(true)
  createdAt DateTime      @default(now())
}

model DatasheetCodeSample {
  id            String          @id @default(cuid())
  part          DatasheetPart   @relation(fields: [partId], references: [id], onDelete: Cascade)
  partId        String
  titleFa       String
  titleEn       String
  language      String
  code          String          @default("")
  notesFa       String?
  notesEn       String?
  source        ResourceSource?
  fileUrl       String?
  fileSizeBytes Int?
  order         Int             @default(0)
  active        Boolean         @default(true)
  createdAt     DateTime        @default(now())
}

model Article {
  id           String   @id @default(cuid())
  slug         String   @unique
  coverImage   String
  tags         String[]
  publishedAt  DateTime
  updatedAt    DateTime // sitemap <lastmod>; moves on edits, unlike publishedAt
  translations ArticleTranslation[]
}

model ArticleTranslation {
  id        String  @id @default(cuid())
  article   Article @relation(fields: [articleId], references: [id])
  articleId String
  locale    Locale
  title     String
  excerpt   String
  body      String

  @@unique([articleId, locale])
}

// URL hygiene. One row per locale-neutral public path: a permanent redirect
// (REDIRECT + targetPath) or a 410 tombstone (GONE). Written by the admin
// actions via src/lib/seo-actions.ts, read by the [slug] pages and src/proxy.ts.
// `ownerKey` is "<entity>:<id>" so an item can reclaim its own old slug.
enum UrlRecordKind {
  REDIRECT
  GONE
}

model UrlRecord {
  id         String        @id @default(cuid())
  path       String        @unique // e.g. "/courses/old-slug", no /en prefix
  kind       UrlRecordKind @default(REDIRECT)
  targetPath String?       // final target; chains are collapsed on write
  ownerKey   String?
  createdAt  DateTime      @default(now())

  @@index([kind])
  @@index([targetPath])
  @@index([ownerKey])
}

model JobPosting {
  id           String   @id @default(cuid())
  titleFa      String
  titleEn      String
  descriptionFa String
  descriptionEn String
  active       Boolean  @default(true)
  expiresAt    DateTime?
  createdAt    DateTime @default(now())
}

model Lead {
  id        String     @id @default(cuid())
  type      LeadType
  name      String
  phone     String?
  email     String?
  message   String?
  metadata  Json?      // e.g. { courseSlug, tier } for enroll leads
  status    LeadStatus @default(NEW)
  createdAt DateTime   @default(now())
}

// Public "انتقادات و پیشنهادات" from /contact-us. Name is optional.
model Feedback {
  id        String   @id @default(cuid())
  name      String?
  message   String
  read      Boolean  @default(false)
  createdAt DateTime @default(now())
}

// Admin auth (custom admin, not public accounts — see admin panel doc)
model AdminUser {
  id           String    @id @default(cuid())
  email        String    @unique
  passwordHash String
  role         String    @default("editor") // "owner" | "editor"
  disabledAt   DateTime? // set by an owner to temporarily suspend the account
  createdAt    DateTime  @default(now())
}

// One-row contact details (general phones, email, footer tagline, social URLs). Singleton:
// id is always "default"; first admin save creates the row. Locations live in
// ContactAddress because a site can have several branches.
model ContactSettings {
  id           String           @id @default("default")
  phones       String[]
  email        String?
  footerTaglineFa String?
  footerTaglineEn String?
  addresses    ContactAddress[]
  telegramUrl  String?
  baleUrl      String?
  youtubeUrl   String?
  aparatUrl    String?
  instagramUrl String?
  updatedAt    DateTime @updatedAt
}

// One physical location, ordered low to high. Edited from /admin/contact;
// shown on /contact-us, in the footer and in the floating contact widget.
model ContactAddress {
  id                String          @id @default(cuid())
  contactSettingsId String
  contactSettings   ContactSettings @relation(fields: [contactSettingsId], references: [id], onDelete: Cascade)
  nameFa      String?
  nameEn      String?
  addressFa   String?
  addressEn   String?
  postalCode  String?
  phones      String[] @default([]) // Branch-specific; independent of general phones.
  mapEmbedUrl String?  // canonical https://www.google.com/maps/embed?... URL
  order       Int      @default(0)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([contactSettingsId, order])
}

// Marketing counters under the homepage hero CTAs. Admin-authored (not counted
// from Lead / Achievement rows) so enrollment tallies can match offline records.
model HomepageStats {
  id             String   @id @default("default")
  boysEnrolled   Int      @default(0)
  girlsEnrolled  Int      @default(0)
  achievements   Int      @default(0)
  updatedAt      DateTime @updatedAt
}

// Slides in the homepage hero carousel, ordered low to high. Zero rows is a
// valid state — the hero falls back to its line-art board.
model HeroSlide {
  id        String   @id @default(cuid())
  image     String   // /uploads/<uuid>.webp
  altFa     String?  // blank falls back to the `home.hero.imageAlt` message
  altEn     String?
  order     Int      @default(0)
  createdAt DateTime @default(now())

  @@index([order])
}
```

## Notes

- **No `User` model for students/parents in v1** — no accounts, no auth for the public. Visitor
  interaction is via `Lead` (contact/enroll/etc. forms that expect a name and a way to reply) and
  `Feedback` (anonymous-allowed criticisms and suggestions on `/contact-us`).
- **Media**: `coverImage`/`photo`/`fileUrl` fields store paths — **using local disk storage for
  now** (see `05-frontend-architecture.md` for the volume setup), not S3/object storage. Revisit
  object storage (Cloudflare R2, MinIO, AWS S3) in a future version if the server moves to
  multiple instances, storage size becomes a problem, or backups need to be offloaded — migration
  is low-effort later since these are just file paths, no schema change required.
- **Download center is fully public** — `DownloadResource` has no gating/lead-capture requirement;
  every resource is directly downloadable/linkable regardless of `source`. Because some resources
  are `HOSTED` (real files, potentially large — installers, part libraries) and others are
  `EXTERNAL` (links out), size hosted files appropriately in mind on the local volume rather than
  the app's own writable layer, and validate `fileUrl` differently depending on `source` (uploaded
  path vs. a well-formed external URL) in the admin form. Same public, no-gating rule applies to
  `SoftwareProduct`/`SoftwareRelease`.
- **Software & Plugins gets its own two-tier model** — one `SoftwareProduct` per app/plugin (with
  a picture and its own page) and one `SoftwareRelease` row per platform/version under it (e.g.
  Windows + macOS builds of the same app). This is the one download-center category that isn't a
  flat DownloadResource list, because a single row can't represent "one product, several files."
- **Products showcase (not software, not checkout)** — `Product` + admin-managed `ProductTag`
  filters live at `/products` and `/products/[slug]`. Each product can carry rich text, a photo
  gallery, videos, an optional integer price with free-text currency labels (`currencyFa` /
  `currencyEn`, e.g. تومان / dollar / rial), an optional related `Course`, and a bilingual specs
  table. Nested children use the same delete-and-recreate pattern as datasheet media. This is
  separate from `SoftwareProduct` in the download center.
- **Datasheets & Docs is a two-level part catalog** — `DatasheetPart` is either a stand-alone
  module (SRF05) or a family (LCD) with variant children. Each leaf page can hold rich text, PDFs,
  videos, a photo gallery, and example code (inline snippet and/or a downloadable file). Public
  routes are `/downloads/datasheets`, `/downloads/datasheets/[slug]`, and
  `/downloads/datasheets/[slug]/[variant]`. Leftover flat `DownloadResource` rows with
  `category = DATASHEETS` stay editable in `/admin/downloads` until deleted.
- **Search**: if/when free-text site search is added, use Postgres `tsvector` columns on
  `CourseTranslation`, `ArticleTranslation`, `Faq` rather than adding a new service.
- **Contact details are one settings row plus a list of locations** — `ContactSettings` is a
  singleton (`id = "default"`) for general phones, email, footer tagline and social links, while
  `ContactAddress` holds up to ten branches, edited together from `/admin/contact`. Each branch has
  optional `nameFa` / `nameEn` fields (up to 100 characters), used consistently in the widget,
  footer, contact page, map captions and structured data. Names use the requested language with
  fallback to the other language; if both are blank, the existing numbered address label is used.
  Each branch also has its own `phones` array (up to ten numbers), shown in the contact page, footer
  and floating widget. General numbers remain separate and are not assigned to branches
  automatically. Each address is bilingual (`addressFa` / `addressEn`) with an optional
  `postalCode` and a canonical Google Maps `mapEmbedUrl` (the admin form accepts a pasted iframe or
  URL and normalizes it). Addresses are ordered low to high by `order`; the admin form replaces the
  whole set on save. Missing fields are omitted on `/contact-us` rather than falling back to
  placeholder copy. Empty footer taglines fall back to the localized default text.
- **Homepage stats are a settings singleton** — `HomepageStats` is one row (`id = "default"`),
  edited from `/admin/homepage-stats`. Three integers (boys enrolled, girls enrolled, achievements)
  drive the count-up strip under the hero CTAs. Numbers are marketing values the admin sets; they
  are not derived from leads or the achievements table. Until the row is saved, the strip is omitted.
- **Hero slides are a collection, not settings** — `HeroSlide` is an ordered table managed from
  `/admin/hero-slides` like any other content type, rather than image columns on a settings
  singleton. "How many photos does the hero show?" is a question a table answers and a fixed set of
  columns cannot; it also means adding a fourth photo needs no schema change. Alt text lives on the
  slide because only whoever uploaded a photo can describe it. Zero rows renders the hero's own
  fallback, so nothing has to be seeded.
- **Migrations**: use `prisma migrate` from day one, committed to the repo, so schema evolves
  with version history.
