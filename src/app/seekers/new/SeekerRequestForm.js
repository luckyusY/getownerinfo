"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { useRouter } from "next/navigation";
import { Banknote, CalendarDays, ListChecks, Mail, MapPin, MessageSquareText, Phone, Tags, User } from "lucide-react";
import { FormField, FormSection, SegmentedControl, SelectInput, SubmitButton, TextareaInput, TextInput } from "@/components/ui/Form";
import administrativeUnits from "@/data/rwandaAdministrativeUnits.json";

export default function SeekerRequestForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [catalog, setCatalog] = useState([]);
  const [postFee, setPostFee] = useState(null);
  const [form, setForm] = useState({
    categorySlug: "",
    subcategoryId: "",
    province: "",
    district: "",
    budgetMin: "",
    budgetMax: "",
    preferredLocation: "",
    quantityType: "",
    details: "",
    validityDays: 30,
    contact: { name: "", phone: "", email: "", preferredContactTime: "" },
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/catalog").then((r) => r.json()).then((j) => {
      setCatalog(j.data?.categories || []);
      if (Number.isFinite(j.data?.seekerPostFee)) setPostFee(j.data.seekerPostFee);
    });
  }, []);

  const category = catalog.find((c) => c.slug === form.categorySlug);
  const province = administrativeUnits.provinces.find((p) => p.name === form.province);
  const phoneOk = !form.contact.phone || /^\+[0-9][0-9 ()-]{6,22}$/.test(form.contact.phone.trim());

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/seekers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categorySlug: form.categorySlug,
          subcategoryId: form.subcategoryId || undefined,
          preferredLocation: [form.district, form.province].filter(Boolean).join(", ") || undefined,
          quantityType: form.quantityType,
          details: form.details,
          contact: form.contact,
          budgetMin: Number(form.budgetMin) || 0,
          budgetMax: Number(form.budgetMax) || 0,
          validityDays: Number(form.validityDays),
        }),
      });
      const j = await res.json();
      if (!j.success) {
        const detail = j.issues ? Object.values(j.issues).flat().join(", ") : j.error;
        throw new Error(detail);
      }
      if (j.data?.needsPayment) {
        if (j.data.redirectUrl) {
          window.location.assign(j.data.redirectUrl);
          return;
        }
        throw new Error("Payment is pending, but the payment provider did not return a checkout link. Please contact support before submitting again.");
      }
      toast("Request posted", { type: "success" });
      router.push("/dashboard/requests");
      router.refresh();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <FormSection
        eyebrow="Client request"
        title="Post a request"
        description="Tell owners what you are looking for. Your contact stays hidden until someone pays the view token."
      >
        <form onSubmit={submit} className="space-y-5">
          <FormField label="Category" required>
            <SelectInput icon={Tags} value={form.categorySlug} onChange={(e) => setForm({ ...form, categorySlug: e.target.value, subcategoryId: "" })} required>
              <option value="">Select category</option>
              {catalog.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </SelectInput>
          </FormField>

          {category && (
            <FormField label="Subcategory" required>
              <SelectInput icon={ListChecks} value={form.subcategoryId} onChange={(e) => setForm({ ...form, subcategoryId: e.target.value })} required>
                <option value="">Select subcategory</option>
                {category.subcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </SelectInput>
            </FormField>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Budget min (Rwf)">
              <TextInput icon={Banknote} type="number" value={form.budgetMin} onChange={(e) => setForm({ ...form, budgetMin: e.target.value })} />
            </FormField>
            <FormField label="Budget max (Rwf)">
              <TextInput icon={Banknote} type="number" value={form.budgetMax} onChange={(e) => setForm({ ...form, budgetMax: e.target.value })} />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Preferred city / province">
              <SelectInput icon={MapPin} value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value, district: "" })}>
                <option value="">Anywhere in Rwanda</option>
                {administrativeUnits.provinces.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </SelectInput>
            </FormField>
            <FormField label="Preferred district">
              <SelectInput icon={MapPin} disabled={!province} value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })}>
                <option value="">Any district</option>
                {(province?.districts || []).map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </SelectInput>
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Quantity / type" hint="e.g. 1 house, 3 bedrooms; 2 laptops">
              <TextInput icon={Tags} value={form.quantityType} onChange={(e) => setForm({ ...form, quantityType: e.target.value })} />
            </FormField>
          </div>

          <FormField label="What exactly do you want?" required>
            <TextareaInput icon={MessageSquareText} rows={4} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} required />
          </FormField>

          <FormField label="Validity">
            <SegmentedControl
              value={Number(form.validityDays)}
              onChange={(validityDays) => setForm({ ...form, validityDays })}
              columns="sm:grid-cols-3"
              options={[
                { value: 7, label: "7 days", description: "Short search", icon: CalendarDays },
                { value: 14, label: "14 days", description: "Balanced", icon: CalendarDays },
                { value: 30, label: "30 days", description: "Maximum reach", icon: CalendarDays },
              ]}
            />
          </FormField>

          <div className="rounded-xl border border-brand/20 bg-brand-50 px-4 py-3 text-sm text-ink">
            <p className="font-bold">Posting fee</p>
            <p className="mt-1 text-ink-soft">
              {postFee == null ? "Loading current fee…" : `${new Intl.NumberFormat("en-RW").format(postFee)} Rwf`}
            </p>
            <p className="mt-1 text-xs text-ink-faint">Your request is published only after the payment is confirmed.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Contact name" hint="Defaults to your account name if left blank.">
              <TextInput icon={User} value={form.contact.name} onChange={(e) => setForm({ ...form, contact: { ...form.contact, name: e.target.value } })} />
            </FormField>
            <FormField label="Contact phone (with country code)" error={phoneOk ? null : "Start with the country code, e.g. +250 788 000 000"} hint="Defaults to your account phone if left blank.">
              <TextInput icon={Phone} type="tel" placeholder="+250 7XX XXX XXX" aria-invalid={!phoneOk} value={form.contact.phone} onChange={(e) => setForm({ ...form, contact: { ...form.contact, phone: e.target.value } })} />
            </FormField>
            <FormField label="Contact email" hint="Defaults to your account email if left blank.">
              <TextInput icon={Mail} type="email" value={form.contact.email} onChange={(e) => setForm({ ...form, contact: { ...form.contact, email: e.target.value } })} />
            </FormField>
          </div>

          <FormField label="Preferred contact time">
            <TextInput icon={CalendarDays} value={form.contact.preferredContactTime} onChange={(e) => setForm({ ...form, contact: { ...form.contact, preferredContactTime: e.target.value } })} placeholder="e.g. weekdays after 5pm" />
          </FormField>

          <SubmitButton className="w-full" loading={loading} disabled={!form.categorySlug || !form.subcategoryId || form.details.length < 3 || !phoneOk || postFee == null}>
            {loading ? "Processing…" : postFee == null ? "Loading fee…" : `Pay ${new Intl.NumberFormat("en-RW").format(postFee)} Rwf & publish`}
          </SubmitButton>
        </form>
      </FormSection>
    </div>
  );
}
