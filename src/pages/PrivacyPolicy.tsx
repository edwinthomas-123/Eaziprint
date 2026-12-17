import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield } from 'lucide-react';
import { APP_WHATSAPP_SUPPORT_URL } from '../constants/contact';

export function PrivacyPolicy() {
  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
      <div className="mb-8">
        <Link to="/" className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-500">
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to Home
        </Link>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-indigo-600 px-8 py-10 text-white text-center">
          <div className="flex justify-center mb-4">
            <div className="bg-white/20 p-3 rounded-2xl">
              <Shield className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-bold mb-2">Privacy Policy</h1>
          <p className="text-indigo-100">Last Updated: {new Date().toLocaleDateString()}</p>
        </div>

        <div className="p-8 md:p-12 prose prose-slate max-w-none prose-headings:text-slate-900 prose-a:text-indigo-600 hover:prose-a:text-indigo-500">
          <p className="lead text-lg text-slate-600 mb-8">
            At EaziPrints ("we," "our," or "us"), we are committed to protecting your privacy and ensuring the security of your personal information and documents. This Privacy Policy explains how we collect, use, store, and protect your information when you use our website (https://eaziprints.in) and our SaaS platform for print shops and customers across Kerala.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">1. Information We Collect</h2>
          <p>We collect information that you provide directly to us when using our services:</p>
          <ul className="list-disc pl-5 space-y-2 mb-6 text-slate-600">
            <li><strong>Account Information:</strong> Name, email address, phone number, and Google authentication data when you register as a customer or shop partner.</li>
            <li><strong>Shop Partner Data:</strong> Business name, address, Kerala district, printer configurations, pricing models, and payout credentials.</li>
            <li><strong>Document Data:</strong> Files and documents you upload for printing, scanning, or processing via our tools.</li>
            <li><strong>Transaction Data:</strong> Order details, print preferences, and payment records (processed securely via our official payment gateway partner).</li>
            <li><strong>Usage Data:</strong> Information about how you interact with our platform, including IP addresses, device types, browser types, and access times.</li>
          </ul>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">2. Why We Collect Information</h2>
          <p>We use the collected information for the following purposes:</p>
          <ul className="list-disc pl-5 space-y-2 mb-6 text-slate-600">
            <li>To provide, maintain, and improve our printing, scanning, and document management services.</li>
            <li>To process your transactions and manage your print orders.</li>
            <li>To route jobs accurately to local print shops and generate QR codes for print retrieval.</li>
            <li>To communicate with you regarding order statuses, platform updates, and customer support.</li>
            <li>To ensure the security and integrity of our platform and prevent fraudulent activities.</li>
          </ul>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">3. Document Storage and Retention</h2>
          <p className="text-slate-600">
            We understand the sensitive nature of the documents you print and process.
          </p>
          <ul className="list-disc pl-5 space-y-2 mb-6 text-slate-600">
            <li><strong>Storage:</strong> Files are stored securely using enterprise-grade cloud storage with encryption at rest and in transit.</li>
            <li><strong>Auto-Deletion:</strong> To minimize data footprint, customer print files are automatically permanently deleted from our servers within 24 to 48 hours after job collection.</li>
            <li><strong>Access Control:</strong> Documents are strictly accessible only by the intended shop partner for the sole purpose of fulfilling the print job.</li>
          </ul>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">4. Payment Information</h2>
          <p className="text-slate-600">
            We use a secure, PCI-DSS compliant third-party payment gateway to process transactions. We do not store your complete credit card numbers, UPI PINs, or bank account credentials on our servers. Your payment information is provided directly to the secure payment processor, whose use of your personal information is governed by their privacy policies. Funds are settled directly to verified accounts.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">5. Cookies and Tracking Technologies</h2>
          <p className="text-slate-600">
            We use cookies and similar tracking technologies to track activity on our platform and hold certain information. Cookies are files with a small amount of data which may include an anonymous unique identifier. You can instruct your browser to refuse all cookies or to indicate when a cookie is being sent, but some features of the platform may not function properly without them.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">6. Analytics</h2>
          <p className="text-slate-600">
            We may use third-party Service Providers to monitor and analyze the use of our Service to improve platform performance, track user engagement, and optimize the routing of print jobs across our partner network.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">7. Data Security</h2>
          <p className="text-slate-600">
            The security of your data is paramount. We employ industry-standard security measures including SSL/TLS encryption, secure database architectures, and strict access controls to protect your personal information and documents from unauthorized access, alteration, disclosure, or destruction. However, no method of transmission over the Internet or electronic storage is 100% secure.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">8. Right to Erasure &amp; Self-Service Data Deletion</h2>
          <p className="text-slate-600 mb-3">
            In compliance with the GDPR and the Indian Digital Personal Data Protection (DPDP) Act, you have the absolute right to have your personal data, uploaded documents, and transaction records permanently deleted.
          </p>
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-4">
            <div>
              <strong className="text-slate-900 text-sm block">Self-Service Data Deletion Portal</strong>
              <span className="text-xs text-slate-500">Purge your files, orders, or phone records instantly without waiting for customer support.</span>
            </div>
            <Link
              to="/data-deletion"
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition shrink-0"
            >
              Open Deletion Portal
            </Link>
          </div>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">9. Third-Party Services &amp; Zero Ad Tracking</h2>
          <p className="text-slate-600">
            We do not sell, rent, or trade your personal data with third-party data brokers or behavioral advertising networks. Our platform integrates strictly with essential service providers necessary for operation: Google Authentication (for partner login), RBI-certified bank-grade payment gateways (for secure checkout), and cloud storage infrastructure with encryption at rest and in transit.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">10. Age Consent &amp; Protection of Minors</h2>
          <p className="text-slate-600">
            Our Service requires users to be at least 18 years of age, or to have obtained explicit consent and supervision from a parent or legal guardian. During checkout and file submission, users must provide explicit affirmation of this age threshold. We do not knowingly collect personal data from unattended minors. If you believe a minor has submitted personal files without consent, please utilize our Data Deletion Portal or contact us immediately.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">11. Changes to This Privacy Policy</h2>
          <p className="text-slate-600">
            We may update our Privacy Policy periodically to reflect new legal or security standards. We will notify users by posting the updated Privacy Policy on this page and updating the "Last Updated" timestamp at the top of this policy.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">12. Business Details &amp; Data Protection Officer</h2>
          <p className="text-slate-600 mb-4">
            If you have any questions, regulatory inquiries, or concerns regarding your privacy, please contact our designated privacy officer:
          </p>
          <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 text-slate-700 text-xs sm:text-sm space-y-1.5">
            <p><strong>Legal Entity:</strong> EaziPrints Technologies (Operated by Edwin Moothedan)</p>
            <p><strong>Registered Office:</strong> Near Municipal Bus Stand, Thrissur, Kerala - 680001, India</p>
            <p><strong>Official Support Email:</strong> <a href="mailto:eazi.prints1@gmail.com" className="text-indigo-600 font-bold hover:underline">eazi.prints1@gmail.com</a></p>
            <p>
              <strong>WhatsApp Support:</strong>{' '}
              <a
                href={APP_WHATSAPP_SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 font-bold hover:underline"
              >
                Message directly on WhatsApp
              </a>{' '}
              (Mon–Sat, 8:00 AM – 9:00 PM IST)
            </p>
            <p><strong>Website:</strong> <a href="https://eaziprints.in" target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">https://eaziprints.in</a></p>
          </div>
        </div>
      </div>
    </div>
  );
}
