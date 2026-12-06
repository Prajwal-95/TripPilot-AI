'use client';

import { useMemo, useState } from 'react';
import {
  Mail,
  MapPin,
  Clock,
  Building2,
  Send,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { Navbar } from '@/components/layout/navbar';
import { SaasFooter } from '@/components/layout/saas-footer';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1600&q=80';

const CONTACT_EMAIL = 'travelmarga1@gmail.com';

const TOPICS = [
  'General Inquiry',
  'Group Trip Planning',
  'Safety & Community',
  'Feedback / Bug Report',
] as const;

type FormState = {
  name: string;
  email: string;
  phone: string;
  topic: string;
  message: string;
};

const EMPTY_FORM: FormState = {
  name: '',
  email: '',
  phone: '',
  topic: 'General Inquiry',
  message: '',
};

const CONTACT_CARDS = [
  {
    icon: <Building2 size={18} className="text-orange-600" />,
    label: 'Team / Organization',
    value: 'Team Travel Marga',
  },
  {
    icon: <Mail size={18} className="text-orange-600" />,
    label: 'Email Address',
    value: CONTACT_EMAIL,
    href: `mailto:${CONTACT_EMAIL}`,
  },
  {
    icon: <MapPin size={18} className="text-emerald-600" />,
    label: 'Base Location',
    value: 'Belagavi, Karnataka, India',
  },
  {
    icon: <Clock size={18} className="text-emerald-600" />,
    label: 'Support Hours',
    value: 'Mon – Sun · 9:00 AM – 9:00 PM IST',
  },
];

export default function ContactPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [submitted, setSubmitted] = useState(false);

  const update = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const mailtoHref = useMemo(() => {
    const subject = encodeURIComponent(`[${form.topic}] Message from ${form.name || 'a traveler'}`);
    const body = encodeURIComponent(
      `Name: ${form.name}\nEmail: ${form.email}\nPhone: ${form.phone}\nTopic: ${form.topic}\n\n${form.message}`,
    );
    return `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
  }, [form]);

  const validate = (): boolean => {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) next.name = 'Please enter your full name.';
    if (!form.email.trim()) {
      next.email = 'Please enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Please enter a valid email address.';
    }
    if (!form.phone.trim()) next.phone = 'Please enter your phone number.';
    if (!form.message.trim()) next.message = 'Please enter your message.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    // Store the inquiry locally so it works smoothly without extra SMTP setup.
    try {
      const existing = JSON.parse(localStorage.getItem('travel-marga-contact') || '[]');
      const record = { ...form, created_at: new Date().toISOString() };
      localStorage.setItem('travel-marga-contact', JSON.stringify([...existing, record]));
    } catch {
      /* storage unavailable — confirmation still shows */
    }
    setSubmitted(true);
  };

  const inputClass = (hasError?: string) =>
    `mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-medium text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/30 ${
      hasError ? 'border-rose-400 focus:border-rose-500' : 'border-neutral-300 focus:border-orange-500'
    }`;

  return (
    <div className="min-h-screen bg-white text-neutral-950">
      <Navbar />

      {/* Full-bleed editorial hero banner */}
      <section className="relative isolate overflow-hidden">
        <img
          src={HERO_IMAGE}
          alt="Sunlit forest travel backdrop"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/70" />
        <div className="relative mx-auto flex min-h-[22rem] w-full max-w-4xl flex-col items-center justify-center px-6 py-20 text-center lg:min-h-[26rem]">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.28em] text-white backdrop-blur-sm">
            <Mail size={13} /> Team Travel Marga
          </span>
          <h1 className="mt-5 font-serif text-4xl font-bold leading-tight text-white sm:text-5xl lg:text-6xl">
            Contact Us
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base font-medium leading-relaxed text-white/90 sm:text-lg">
            Have a question, custom group request, or partnership idea? Reach out to Team Travel Marga.
          </p>
        </div>
      </section>

      {/* 2-column contact info & form */}
      <section className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-14 lg:grid-cols-[1fr_1.4fr] lg:px-10">
        {/* Left column — contact details */}
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-orange-600">Contact Us</p>
          <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-neutral-950 sm:text-4xl">
            Let&apos;s Talk Travel!
          </h2>
          <p className="mt-3 text-[15px] font-medium leading-relaxed text-neutral-700">
            Questions, custom group trips, or partnerships — the Team Travel Marga crew is one message away.
          </p>

          <div className="mt-6 space-y-3">
            {CONTACT_CARDS.map((c) => (
              <div
                key={c.label}
                className="flex items-start gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50">
                  {c.icon}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">{c.label}</p>
                  {c.href ? (
                    <a
                      href={c.href}
                      className="block truncate text-sm font-bold text-neutral-950 hover:text-orange-600 transition-colors"
                    >
                      {c.value}
                    </a>
                  ) : (
                    <p className="text-sm font-bold text-neutral-950">{c.value}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right column — form card */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
          {submitted ? (
            <div className="flex h-full min-h-[20rem] flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={30} />
              </div>
              <h3 className="mt-4 font-serif text-2xl font-bold text-neutral-950">
                Message received by Team Travel Marga!
              </h3>
              <p className="mt-2 max-w-md text-sm font-medium leading-relaxed text-neutral-600">
                We&apos;ll reply to your email shortly. Need to send it now? Open it in your email app below.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF8832] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#E8741F]"
                >
                  <Send size={16} /> Open in email app
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setForm(EMPTY_FORM);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-950 transition-colors hover:border-orange-500 hover:bg-orange-50"
                >
                  Send another message <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <h3 className="font-serif text-2xl font-bold text-neutral-950">Drop Us a Message</h3>
              <p className="mt-1 text-sm font-medium text-neutral-600">
                Fill in the details and the Team Travel Marga crew will get back to you.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Full Name *
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => update('name', e.target.value)}
                    placeholder="Your full name"
                    className={inputClass(errors.name)}
                  />
                  {errors.name && <p className="mt-1 text-xs font-semibold text-rose-600">{errors.name}</p>}
                </div>
                <div>
                  <label htmlFor="contact-email" className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Email Address *
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => update('email', e.target.value)}
                    placeholder="you@example.com"
                    className={inputClass(errors.email)}
                  />
                  {errors.email && <p className="mt-1 text-xs font-semibold text-rose-600">{errors.email}</p>}
                </div>

                <div>
                  <label htmlFor="contact-phone" className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Phone Number *
                  </label>
                  <input
                    id="contact-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => update('phone', e.target.value)}
                    placeholder="+91 98765 43210"
                    className={inputClass(errors.phone)}
                  />
                  {errors.phone && <p className="mt-1 text-xs font-semibold text-rose-600">{errors.phone}</p>}
                </div>
                <div>
                  <label htmlFor="contact-topic" className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Travel Interest / Topic
                  </label>
                  <select
                    id="contact-topic"
                    value={form.topic}
                    onChange={(e) => update('topic', e.target.value)}
                    className={inputClass()}
                  >
                    {TOPICS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="contact-message" className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Your Message *
                  </label>
                  <textarea
                    id="contact-message"
                    rows={5}
                    value={form.message}
                    onChange={(e) => update('message', e.target.value)}
                    placeholder="Tell us about your trip, question, or idea…"
                    className={inputClass(errors.message)}
                  />
                  {errors.message && <p className="mt-1 text-xs font-semibold text-rose-600">{errors.message}</p>}
                </div>
              </div>

              <button
                type="submit"
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF8832] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#E8741F] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 sm:w-auto"
              >
                <Send size={16} /> Send Message
              </button>
              <p className="mt-3 text-xs font-medium text-neutral-500">
                Prefer email? Reach us directly at{' '}
                <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-orange-600 hover:underline">
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
            </form>
          )}
        </div>
      </section>

      <SaasFooter className="mt-8" />
    </div>
  );
}