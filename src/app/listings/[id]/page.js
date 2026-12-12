import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, CalendarDays, Eye, FileText, KeyRound, LayoutDashboard, Lock, MapPin, ShieldAlert, Store, UserPlus } from "lucide-react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import Category from "@/models/Category";
import User from "@/models/User";
import TokenUnlock from "@/models/TokenUnlock";
import { getSession } from "@/lib/auth";
import { buildRevealedContact, activePackFor } from "@/lib/unlockService";
import { packOffersFor, tokenGroupFor, TOKEN_GROUPS } from "@/data/tokenPacks";
import { LISTING_STATUS, ROLES, SELLER_ROLES } from "@/lib/constants";
import { publicListingFilter, verifiedOwnerIds } from "@/lib/listingQuery";
import { formatRwf, formatDate } from "@/lib/format";
import UnlockPanel from "./UnlockPanel";
import Gallery from "./Gallery";
import ChatBox from "@/components/ChatBox";
import Badge from "@/components/ui/Badge";
import FavoriteButton from "@/components/FavoriteButton";
import ShareButton from "@/components/ShareButton";
import ReportButton from "@/components/ReportButton";
import PropertyCard from "@/components/PropertyCard";
import { getListingForm } from "@/data/listingForms";

/**
 * What the token actually buys on *this* listing.
 *
 * This used to be a fixed three-item list rendered on every listing — owner
 * contact, keys manager, exact address — while the panel that reveals them
 * renders each only when it is present. A buyer could pay against three
 * promises and receive one line. Everything but the owner's own contact is
 * optional on the model, so the promise is now built from the document.
 */
function unlockIncludes(listing) {
  const c = listing.contact || {};
  const where = listing.location || {};

  const address = [
    where.upi && "UPI",
    where.street && "street",
    where.houseNumber && "house number",
    where.mapsLink && "map location",
    Number.isFinite(where.mapsPin?.lat) && Number.isFinite(where.mapsPin?.lng) && "map pin",
  ].filter(Boolean);

  return [
    {
      label: "Owner's full name, phone & email",
      has: Boolean(c.ownerName || c.ownerPhone),
    },
    {
      label: "WhatsApp / second phone number",
      has: Boolean(c.whatsapp || c.ownerPhone2),
    },
    {
      label: "Company, TIN & representative",
      has: Boolean(c.companyName || c.tin || c.managerName),
    },
    {
      label: "Keys manager / caretaker contact",
      has: Boolean(c.keysManagerName || c.keysManagerPhone),
    },
    {
      label: "Other named contact",
      has: Boolean(c.thirdPartyContact || c.thirdPartyName),
    },
    {
      label: "How to apply",
      has: Boolean(c.applicationMethod || c.applicationLink),
    },
    {
      label: "Portfolio",
      has: Boolean(c.portfolioLinks || c.portfolioDescription),
    },
    {
      label: address.length ? `Exact address (${address.join(", ")})` : "Exact address",
      has: address.length > 0,
    },
  ].filter((item) => item.has);
}


export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  try {
    await connectDB();
    const l = await Listing.findById(params.id).select("title description price status").lean();
    if (!l || l.status !== LISTING_STATUS.ACTIVE) return { title: "Listing" };
    return {
      title: l.title,
      description: (l.description || `${l.title} — unlock the owner’s contact with a token fee.`).slice(0, 160),
      openGraph: { title: l.title, description: `${formatRwf(l.price)} - getownerinfo` },
    };
  } catch {
    return { title: "Listing" };
  }
}

export default async function ListingDetail({ params }) {
  await connectDB();
  let listing;
  try {
    listing = await Listing.findById(params.id);
  } catch {
    notFound();
  }
  if (!listing) notFound();

  // A listing that is not live is still viewable by the people who own or
  // review it — that is the draft "Preview" action. Everyone else gets a 404.
  const viewer = getSession();
  const isPreviewer =
    !!viewer &&
    (listing.owner.toString() === viewer.sub ||
      viewer.role === ROLES.ADMIN ||
      (viewer.role === ROLES.MANAGER && listing.assignedManager?.toString() === viewer.sub));
  const isPreview = listing.status !== LISTING_STATUS.ACTIVE;
  if (isPreview && !isPreviewer) notFound();

  // Count the view once the listing is live and the viewer is not its owner.
  // Fire-and-forget: a counter must never block or break the page.
  if (!isPreview && !isPreviewer) {
    Listing.updateOne({ _id: listing._id }, { $inc: { viewCount: 1 } }).catch(() => {});
  }

  const category = await Category.findById(listing.category).lean();
  // Owner verification state — the payoff for the whole KYC chain, shown right
  // where the buyer decides whether to pay for contact details.
  const listingOwner = await User.findById(listing.owner).select("isVerified").lean();
  const ownerVerified = Boolean(listingOwner?.isVerified);
  const pub = listing.toPublicJSON();
  // Labels and order come from the category's listing form; anything stored
  // before the forms existed still shows, under its own key.
  const form = getListingForm(category?.slug);
  const labelOf = Object.fromEntries(form.fields.map((f) => [f.key, f.label.replace(/\s*\(optional\)$/i, "")]));
  const order = form.fields.map((f) => f.key);
  const visibleAttributes = Object.entries(pub.attributes || {})
    .filter(([, value]) => value !== "" && value != null && (!Array.isArray(value) || value.length > 0))
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const session = viewer;
  const isListingOwner = !!session && listing.owner.toString() === session.sub;
  const canMessageAsBuyer = !!session && !isListingOwner && [ROLES.BUYER, ...SELLER_ROLES].includes(session.role);
  const canUnlock = !!session && !isListingOwner && [ROLES.BUYER, ...SELLER_ROLES, ROLES.ADMIN].includes(session.role);
  let initialRevealed = null;
  // The unlock's own id, so the panel can point at the contact sheet that
  // survives this listing going inactive.
  let initialUnlockId = null;

  // Token packs for this kind of listing, and any credits the viewer has left.
  const tokenGroup = tokenGroupFor(category?.slug, listing.transactionType);
  const packOffers = packOffersFor(tokenGroup);
  let activePackInfo = null;
  if (session && canUnlock) {
    const pack = await activePackFor(session.sub, tokenGroup);
    if (pack) {
      activePackInfo = {
        remaining: pack.credits - pack.used,
        expiresAt: pack.expiresAt.toISOString(),
        groupLabel: TOKEN_GROUPS[tokenGroup]?.label,
      };
    }
  }

  if (session) {
    const unlock = await TokenUnlock.findOne({ user: session.sub, listing: listing._id });
    if (unlock) {
      initialRevealed = buildRevealedContact(listing, unlock.watermark);
      initialUnlockId = unlock._id.toString();
    }
  }

  // Similar active listings in the same category (excluding this one).
  const similarDocs = await Listing.find(
    publicListingFilter({ category: listing.category, _id: { $ne: listing._id } })
  ).sort({ createdAt: -1 }).limit(3).lean();
  const similarVerified = await verifiedOwnerIds(similarDocs, User);
  const similar = similarDocs.map((l) => ({
    id: l._id.toString(),
    title: l.title,
    images: (l.images || []).map((m) => m.url),
    price: l.price,
    transactionType: l.transactionType,
    model: l.model,
    location: { area: l.location?.area || null },
    categoryName: category?.name || "Listing",
    ownerVerified: similarVerified.has(l.owner?.toString()),
  }));

  // JSON-LD structured data for SEO / rich results.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: pub.title,
    description: (pub.description || pub.title).slice(0, 300),
    image: pub.images?.[0] ? [pub.images[0]] : undefined,
    category: category?.name,
    offers: {
      "@type": "Offer",
      price: pub.price,
      priceCurrency: "RWF",
      availability: "https://schema.org/InStock",
    },
  };

  return (
    <div className="min-h-screen">
      <script type="application/ld+json" // Escape "<" so a title or description containing "</script>" cannot close
        // this tag and run as markup — the content is owner-supplied.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-8">
        <Link href="/listings" className="inline-flex items-center gap-2 text-sm font-semibold text-ink-soft hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Back to listings
        </Link>

        {isPreview && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-bold">
              Preview — this listing is {listing.status.replace(/_/g, " ")} and is not visible to buyers.
            </p>
            {listing.status === "rejected" && listing.rejectionReason && (
              <p className="mt-1">Reason: {listing.rejectionReason}</p>
            )}
            {isListingOwner && ["draft", "rejected"].includes(listing.status) && (
              <Link href={`/dashboard/owner/listings/new?draft=${listing._id.toString()}`} className="mt-2 inline-flex font-bold underline">
                Continue editing
              </Link>
            )}
          </div>
        )}

        <div className="mt-4 grid gap-8 md:grid-cols-5">
          <div className="md:col-span-3">
            <Gallery images={pub.images || []} title={pub.title} />

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Badge tone={pub.transactionType === "rent" ? "info" : "gold"}>
                {pub.transactionType === "rent" ? "For rent" : "For sale"}
              </Badge>
              {pub.model === "A" && <Badge tone="brand">Exclusive</Badge>}
              <span className="text-sm text-ink-faint">{category?.name} - {pub.itemType}</span>
            </div>

            <h1 className="mt-2 font-display text-3xl font-semibold text-ink">{pub.title}</h1>
            <p className="mt-2 font-display text-3xl font-semibold text-brand">{formatRwf(pub.price)}</p>

            {/* Trust signals */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-soft">
              {ownerVerified ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <BadgeCheck className="h-4 w-4" /> Verified owner
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink-faint" title="This owner has not completed identity verification.">
                  <ShieldAlert className="h-4 w-4" /> Owner not yet verified
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-ink-faint" /> Posted {formatDate(listing.createdAt)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Eye className="h-4 w-4 text-ink-faint" /> {listing.unlockCount ?? 0} unlock{(listing.unlockCount ?? 0) === 1 ? "" : "s"}
              </span>
              {pub.location?.area && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-brand" /> {pub.location.area}
                </span>
              )}
            </div>

            {/* Save / Share */}
            <div className="mt-4 flex flex-wrap gap-2">
              <FavoriteButton listingId={listing._id.toString()} variant="button" />
              <ShareButton title={pub.title} />
            </div>

            {/* Reporting is only useful from someone who isn't the owner. */}
            {session && !isListingOwner && (
              <div className="mt-3">
                <ReportButton listingId={listing._id.toString()} />
              </div>
            )}

            {pub.description && <p className="mt-6 whitespace-pre-line leading-relaxed text-ink-soft">{pub.description}</p>}

            {visibleAttributes.length > 0 && (
              <section className="mt-6 rounded-xl border border-line bg-surface p-4">
                <h2 className="font-display text-lg font-bold text-ink">{category?.slug === "real-estate" ? "Property details" : "Details"}</h2>
                <dl className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-2">
                  {visibleAttributes.map(([key, value]) => (
                    <div key={key}>
                      <dt className="text-xs font-bold uppercase tracking-wide text-ink-faint">{labelOf[key] || key}</dt>
                      <dd className="mt-1 text-sm font-semibold text-ink">{Array.isArray(value) ? value.join(", ") : String(value)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {pub.documents?.length > 0 && (
              <section className="mt-6 rounded-xl border border-line bg-surface p-4">
                <h2 className="font-display text-lg font-bold text-ink">Attachments</h2>
                <ul className="mt-3 grid gap-2">
                  {pub.documents.map((d) => (
                    <li key={d.url}>
                      <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand hover:underline">
                        <FileText className="h-4 w-4" /> {d.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {pub.features?.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2">
                {pub.features.map((f) => (
                  <li key={f} className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft">{f}</li>
                ))}
              </ul>
            )}

            {!session && (
              <div className="mt-8 rounded-xl border border-brand/20 bg-brand-50 p-4">
                <h2 className="font-display text-lg font-bold text-ink">Ready to contact the real owner?</h2>
                <p className="mt-1 text-sm text-ink-soft">Create an account to save listings, unlock owner contact details, or list your own property later.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/login" className="btn-primary"><UserPlus className="h-4 w-4" /> Sign in to unlock</Link>
                  <Link href="/register?role=owner" className="btn-outline"><Store className="h-4 w-4" /> List your property</Link>
                </div>
              </div>
            )}

            {isListingOwner && (
              <div className="mt-8 rounded-xl border border-line bg-panel p-4">
                <h2 className="font-display text-lg font-bold text-ink">This is your listing</h2>
                <p className="mt-1 text-sm text-ink-soft">Manage buyer interest, messages, and outcome reporting from your owner dashboard.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/dashboard/owner" className="btn-primary"><LayoutDashboard className="h-4 w-4" /> Manage listings</Link>
                  <Link href="/dashboard/owner/messages" className="btn-outline">Messages</Link>
                </div>
              </div>
            )}

            {canMessageAsBuyer && (
              <div className="mt-8">
                <h2 className="mb-2 font-display text-lg font-semibold text-ink">Ask the owner</h2>
                <ChatBox listingId={listing._id.toString()} side="buyer" />
              </div>
            )}
          </div>

          <aside className="md:col-span-2">
            <div className="card sticky top-20 premium-hover">
              {isListingOwner ? (
                <>
                  <p className="font-display text-base font-semibold text-ink">Owner controls</p>
                  <p className="mt-0.5 text-sm text-ink-soft">Track unlocks and report deals from your dashboard.</p>
                  <div className="mt-4 grid gap-2">
                    <Link href="/dashboard/owner" className="btn-primary"><LayoutDashboard className="h-4 w-4" /> Dashboard</Link>
                    <Link href="/dashboard/owner/listings/new" className="btn-outline">Create another listing</Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-display text-base font-semibold text-ink">Direct owner contact</p>
                  <p className="mt-0.5 text-sm text-ink-soft">A token pack reveals the owner&apos;s own contact details on this and similar listings.</p>
                  <div className="mt-4">
                    <UnlockPanel
                      listingId={listing._id.toString()}
                      loggedIn={canUnlock}
                      area={pub.location?.area}
                      initialRevealed={initialRevealed}
                      initialUnlockId={initialUnlockId}
                      offers={packOffers}
                      activePack={activePackInfo}
                    />
                  </div>
                </>
              )}

              {!isListingOwner && !initialRevealed && (
                <div className="mt-4 border-t border-line pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-faint">
                    <Lock className="h-3.5 w-3.5" /> What you unlock
                  </p>
                  {unlockIncludes(listing).length === 0 ? (
                    <p className="mt-2 text-sm font-semibold text-ink-soft">
                      This listing has no contact details stored, so there is nothing to
                      unlock. Message the owner instead, or report the listing.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-sm text-ink-soft">
                      {unlockIncludes(listing).map(({ label }) => (
                        <li key={label} className="flex items-start gap-2">
                          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> {label}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-[11px] font-semibold text-ink-faint">
                    Yours to keep as a contact sheet, even if the listing comes down later.
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Similar listings */}
        {similar.length > 0 && (
          <section className="mt-16">
            <h2 className="font-display text-2xl font-bold text-ink">Similar listings</h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((l) => <PropertyCard key={l.id} listing={l} />)}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
