import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Scale } from 'lucide-react';
import { APP_WHATSAPP_SUPPORT_URL } from '../constants/contact';

export function TermsAndConditions() {
  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
      <div className="mb-8">
        <Link to="/" className="inline-flex items-center text-sm font-medium text-indigo-600 hover:text-indigo-500">
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to Home
        </Link>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 px-8 py-10 text-white text-center">
          <div className="flex justify-center mb-4">
            <div className="bg-white/10 p-3 rounded-2xl">
              <Scale className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-bold mb-2">Terms and Conditions</h1>
          <p className="text-slate-300">Last Updated: {new Date().toLocaleDateString()}</p>
        </div>

        <div className="p-8 md:p-12 prose prose-slate max-w-none prose-headings:text-slate-900 prose-a:text-indigo-600 hover:prose-a:text-indigo-500">
          <p className="lead text-lg text-slate-600 mb-8">
            Welcome to EaziPrints. These Terms and Conditions outline the rules and regulations for the use of EaziPrints's Website, located at https://eaziprints.in, and our associated SaaS application and print stores.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">1. Acceptance of Terms</h2>
          <p>
            By accessing this website and using our SaaS application, we assume you accept these terms and conditions in full. Do not continue to use EaziPrints if you do not agree to take all of the terms and conditions stated on this page.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">2. Eligibility</h2>
          <p>
            You must be at least 18 years of age to use our Services. By using our Services and agreeing to these terms, you warrant and represent that you are at least 18 years of age.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">3. User Accounts</h2>
          <p>
            When you create an account with us, you must provide us information that is accurate, complete, and current at all times. Failure to do so constitutes a breach of the Terms, which may result in immediate termination of your account on our Service.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">4. Shop Owner Accounts</h2>
          <p>
            Shop Owners who register on our platform must provide valid business details and ensure their printing equipment is capable of fulfilling orders as configured. Shop Owners are responsible for setting their own prices, managing their hardware, and processing jobs in a timely manner.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">5. Payments, Order Processing &amp; Weekly Partner Settlements</h2>
          <p>
            All online print transactions are collected and processed securely through EaziPrints's authorized payment gateway infrastructure. By confirming checkout, customers authorize EaziPrints to collect the total payable amount displayed for the print order, and shop partners authorize EaziPrints to receive and reconcile customer payments on their behalf in accordance with applicable settlement schedules.
          </p>
          <p>
            To keep online checkout fast, reliable, and free of setup friction for print partners, EaziPrints operates a unified payment gateway for all partner counters so customers can complete orders seamlessly in a single checkout step.
          </p>
          <p>
            Print shop partners are not required to maintain an independent payment gateway account. Partners provide a valid UPI ID along with the registered UPI account holder name during onboarding, and EaziPrints settles verified partner print earnings every Sunday to the registered UPI credentials on file. Partners are responsible for keeping their UPI ID and registered account name accurate in Dashboard &rarr; Settlements.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">6. Print Policy, Refunds &amp; Cancellations</h2>
          <p>
            <strong>Print Policy:</strong> No refunds are provided for taking prints. If any problem occurs with your print (such as a printer jam, ink quality issue, wrong print output, or shop counter issue), please connect directly with the <strong>shop owner</strong>. Refunds are provided only for eligible product purchases placed in the <strong>EaziPrints Store</strong>. For full details, please consult our{' '}
            <Link to="/refund" className="text-indigo-600 font-bold underline">
              Refund &amp; Cancellation Policy
            </Link>.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">7. Subscription</h2>
          <p>
            Certain advanced features for Shop Owners may be subject to subscription fees. Subscriptions are billed in advance on a recurring and periodic basis (Billing Cycle). At the end of each Billing Cycle, your Subscription will automatically renew unless you cancel it.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">8. Printing Policy and Printer Failures</h2>
          <p>
            While we strive for high reliability, we do not guarantee that your files will be printed perfectly without error. Factors such as printer malfunction, network outages, or paper jams at the destination shop can occur. Because no refunds are provided for taking prints, if any problem occurs with your print, please connect directly with the shop owner for assistance or a reprint.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">9. User Responsibilities</h2>
          <p>
            You are responsible for safeguarding the password that you use to access the Service and for any activities or actions under your password. You agree not to disclose your password to any third party.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">10. Copyright and Intellectual Property</h2>
          <p>
            The Service and its original content (excluding Content provided by users), features, and functionality are and will remain the exclusive property of EaziPrints and its licensors. The Service is protected by copyright, trademark, and other laws of India.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">11. Prohibited Content and File Upload Rules</h2>
          <p>
            You may not upload documents that contain illegal, offensive, explicit, or otherwise prohibited content. You warrant that you hold the necessary rights and permissions to print any documents you upload. We reserve the right to delete files that violate these terms or exceed our storage limits.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">12. Liability Limitation</h2>
          <p>
            In no event shall EaziPrints, nor its directors, employees, partners, agents, suppliers, or affiliates, be liable for any indirect, incidental, special, consequential or punitive damages, including without limitation, loss of profits, data, use, goodwill, or other intangible losses, resulting from your access to or use of or inability to access or use the Service.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">13. Account Suspension and Termination</h2>
          <p>
            We may terminate or suspend your account immediately, without prior notice or liability, for any reason whatsoever, including without limitation if you breach the Terms. Upon termination, your right to use the Service will immediately cease.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">14. Governing Law and Legal Jurisdiction</h2>
          <p>
            These Terms shall be governed and construed in accordance with the laws of India. Any legal dispute or claim arising out of or related to these Terms will be subject to the exclusive jurisdiction of the competent courts in Thrissur / Kochi, Kerala, India.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">15. Open Font &amp; Asset Licensing</h2>
          <p>
            The typography used in this service includes Inter and Material Symbols provided under the SIL Open Font License (OFL 1.1). User interface iconography is licensed under the ISC License by Lucide Contributors. Graphical assets are used under free commercial license agreements.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">16. Business Identity &amp; Contact Information</h2>
          <p className="text-slate-600 mb-4">
            For legal notices, business inquiries, or customer disputes, reach us directly:
          </p>
          <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 text-slate-700 text-xs sm:text-sm space-y-1.5">
            <p><strong>Legal Entity:</strong> EaziPrints Technologies (Operated by Edwin Moothedan)</p>
            <p><strong>Registered Address:</strong> Near Municipal Bus Stand, Thrissur, Kerala - 680001, India</p>
            <p><strong>Customer Support:</strong> <a href="mailto:eazi.prints1@gmail.com" className="text-indigo-600 font-bold hover:underline">eazi.prints1@gmail.com</a></p>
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
