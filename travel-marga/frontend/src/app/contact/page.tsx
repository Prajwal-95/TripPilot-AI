'use client';

import { useMemo, useState } from 'react';
import { Mail, MapPin, Clock, Building2, Send, CheckCircle2, ArrowRight } from 'lucide-react';
import { Navbar } from '@/components/layout/navbar';
import { SaasFooter } from '@/components/layout/saas-footer';

const HERO_IMAGE = '/images/contact-hero.jpg';

const CONTACT_EMAIL = 'travelmarga1@gmail.com';
const CONTACT_LOCATION = 'Belagavi, Karnataka, India';

const TOPICS = [
  'General Inquiry',
  'Group Trip Planning',
  'Safety & Community',
  'Feedback / Bug Report',
] as const;

const FAQS = [
  {
    q: 'How quickly will Team Travel Marga reply?',
    a: 'We respond to all inquiries within 1–2 business days at travelmarga1@gmail.com.',
  },
  {
    q: 'Can I request a custom group trip?',
    a: 'Yes. Share your destination, dates, group size and budget, and we will build a tailored itinerary for your group.',
  },
  {
    q: 'Is my contact information kept private?',
    a: 'Yes. Your email and phone are never shared with other travelers or third parties — see our Privacy & Safety Commitment on the About page.',
  },
  {
    q: 'Where is Team Travel Marga based?',
    a: 'We are based in Belagavi, Karnataka, India, and serve travelers worldwide.',
  },
];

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
    icon: <Building2 size={18} className="text-[#FF8832]" />,
    label: 'Team / Organization',
    value: 'Team Travel Marga',
  },
  {
    icon: <Mail size={18} className="text-[#FF8832]" />,
    label: 'Email Address',
    value: CONTACT_EMAIL,
    href: `mailto:${CONTACT_EMAIL}`,
  },
  {
    icon: <MapPin size={18} className="text-[#15803D]" />,
    label: 'Base Location',
    value: CONTACT_LOCATION,
  },
  {
    icon: <Clock size={18} className="text-[#15803D]" />,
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
    `mt-1 w-full rounded-xl border bg-[#FFFFFF] px-3 py-2.5 text-sm font-medium text-[#0A0A0A] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#FF8832]/30 ${
      hasError ? 'border-[#FF8832]' : 'border-neutral-300 focus:border-[#FF8832]'
    }`;

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0A0A0A]">
      <Navbar />

      {/* Editorial hero banner — pure white canvas, black text */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-14 lg:py-20">
        <div className="text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#FF8832]">
            Contact Us
          </p>
          <h1 className="mt-4 font-serif text-4xl font-bold leading-tight text-[#0A0A0A] sm:text-5xl lg:text-6xl">
            Let’s Talk Travel
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base font-medium leading-relaxed text-[#0A0A0A]/90 sm:text-lg">
            Have a question, custom group request, or partnership idea? Reach out to Team Travel Marga.
          </p>
        </div>
      </section>

      {/* 2-column contact info & form */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-16">
        <div className="grid max-w-none w-full grid-cols-1 gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-12">
          {/* Left column — contact details */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#FF8832]">
              Contact Us
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-[#0A0A0A] sm:text-4xl">
              Let’s Talk Travel!
            </h2>
            <p className="mt-3 text-[15px] font-medium leading-relaxed text-[#0A0A0A]/85">
              Questions, custom group trips, or partnerships — the Team Travel Marga crew is one message away.
            </p>

            <div className="mt-8 space-y-4">
              {CONTACT_CARDS.map((c) => (
                <div
                  key={c.label}
                  className="flex items-start gap-3 rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-5 shadow-sm"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50">
                    {c.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                      {c.label}
                    </p>
                    {c.href ? (
                      <a
                        href={c.href}
                        className="block truncate text-sm font-bold text-[#0A0A0A] hover:text-[#FF8832] transition-colors"
                      >
                        {c.value}
                      </a>
                    ) : (
                      <p className="text-sm font-bold text-[#0A0A0A]">{c.value}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right column — form card */}
          <div className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-6 shadow-sm sm:p-8">
            {submitted ? (
              <div className="flex h-full min-h-[20rem] flex-col items-center justify-center text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF6EE] text-[#15803D]">
                  <CheckCircle2 size={30} />
                </div>
                <h3 className="mt-4 font-serif text-2xl font-bold text-[#0A0A0A]">
                  Message received by Team Travel Marga!
                </h3>
                <p className="mt-2 max-w-md text-sm font-medium leading-relaxed text-[#0A0A0A]/75">
                  We&apos;ll reply to your email shortly. Need to send it now? Open it in your email app below.
                </p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#0A0A0A] transition-colors hover:border-[#FF8832] hover:bg-[#FFF4EA]"
                  >
                    Send another message <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                <h3 className="font-serif text-2xl font-bold text-[#0A0A0A]">Drop Us a Message</h3>
                <p className="mt-1 text-sm font-medium text-[#0A0A0A]/75">
                  Fill in the details and the Team Travel Marga crew will get back to you.
                </p>

                <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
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
                    {errors.name && <p className="mt-1 text-xs font-semibold text-[#C25E12]">{errors.name}</p>}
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
                    {errors.email && <p className="mt-1 text-xs font-semibold text-[#C25E12]">{errors.email}</p>}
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
                    {errors.phone && <p className="mt-1 text-xs font-semibold text-[#C25E12]">{errors.phone}</p>}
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
                    {errors.message && <p className="mt-1 text-xs font-semibold text-[#C25E12]">{errors.message}</p>}
                  </div>
                </div>

                <button
                  type="submit"
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF8832] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#E8741F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] focus-visible:ring-offset-2 sm:w-auto"
                >
                  <Send size={16} /> Send Message
                </button>
                <p className="mt-3 text-xs font-medium text-neutral-500">
                  Prefer email? Reach us directly at{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[#FF8832] hover:underline">
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Quick FAQ / Support Topics — balanced row below the grid */}
      <section className="mx-auto max-w-7xl px-6 lg:px-10 py-16">
        <div className="text-center mb-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#15803D]">
            Quick FAQ
          </p>
          <h2 className="mt-4 font-serif text-3xl font-bold leading-tight text-[#0A0A0A] sm:text-4xl">
            Support Topics
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FAQS.map((f) => (
            <div key={f.q} className="rounded-2xl border border-neutral-200 bg-[#FFFFFF] p-6 shadow-sm">
              <h3 className="font-bold text-[#0A0A0A] leading-snug">{f.q}</h3>
              <p className="mt-3 text-sm font-medium leading-relaxed text-[#0A0A0A]/85">{f.a}</p>
            </div>
          ))}
        </div>
      </section>

      <SaasFooter className="mt-8" />
    </div>
  );
}
