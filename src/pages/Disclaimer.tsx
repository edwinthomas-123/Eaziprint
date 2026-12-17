import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { APP_WHATSAPP_SUPPORT_URL } from '../constants/contact';

export function Disclaimer() {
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
              <AlertTriangle className="w-8 h-8 text-white" />
            </div>
          </div>
          <h1 className="text-3xl font-bold mb-2">Disclaimer</h1>
          <p className="text-slate-300">Last Updated: {new Date().toLocaleDateString()}</p>
        </div>

        <div className="p-8 md:p-12 prose prose-slate max-w-none prose-headings:text-slate-900 prose-a:text-indigo-600 hover:prose-a:text-indigo-500">
          <p className="lead text-lg text-slate-600 mb-8">
            The information contained on the EaziPrints website (https://eaziprints.in) and our print SaaS platform is for general information and software service purposes only.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">1. Software Provider Status</h2>
          <p>
            EaziPrints provides a software-as-a-service platform designed to facilitate communication, file transfer, and payment processing between customers and independent print shop partners. <strong>EaziPrints does not directly own or operate the physical printing machinery at third-party destination print shops.</strong>
          </p>
          <p>
            By using our platform, you acknowledge and agree that EaziPrints acts as a technological intermediary, store facilitator, and software provider.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">2. Limitation of Responsibility for Print Output</h2>
          <p>
            Because independent partner print shops operate local production, EaziPrints disclaims direct physical liability for the following, while providing quality review mediation:
          </p>
          <ul className="list-disc pl-5 space-y-2 mt-4 text-slate-600">
            <li><strong>Printer Quality:</strong> Variations in color accuracy or resolution caused by third-party local hardware limitations.</li>
            <li><strong>Shop Partner Mistakes:</strong> Errors made by individual shop personnel when finishing or handling paper.</li>
            <li><strong>Paper Quality:</strong> Natural variations in raw paper stock across paper mills.</li>
            <li><strong>Transit Delays:</strong> Courier or local delivery delays due to weather or traffic conditions.</li>
          </ul>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">3. User-Uploaded Content</h2>
          <p>
            Users warrant that they hold the legal right to print all documents uploaded to EaziPrints. EaziPrints is not responsible for copyright violations committed by users uploading third-party proprietary artwork without authorization.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">4. "As Is" Service</h2>
          <p>
            The software and platform provided by EaziPrints are offered on an "as is" and "as available" basis. We continuously strive for 99.9% uptime, reliable print routing, and secure online payment processing.
          </p>

          <h2 className="text-xl font-bold mt-8 mb-4 pb-2 border-b border-slate-100">5. Contact Information</h2>
          <p className="text-slate-600 mb-4">
            If you have any questions regarding this Disclaimer or need assistance with an order, please contact:
          </p>
          <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 text-slate-700">
            <p className="mb-2"><strong>Business Name:</strong> EaziPrints</p>
            <p className="mb-2"><strong>Operator:</strong> Edwin Moothedan</p>
            <p className="mb-2"><strong>Email:</strong> <a href="mailto:eazi.prints1@gmail.com" className="text-indigo-600 hover:underline">eazi.prints1@gmail.com</a></p>
            <p className="mb-2">
              <strong>WhatsApp Support:</strong>{' '}
              <a
                href={APP_WHATSAPP_SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 font-semibold hover:underline"
              >
                Message directly on WhatsApp
              </a>
            </p>
            <p className="mb-2"><strong>Region:</strong> Kerala, India</p>
            <p><strong>Website:</strong> https://eaziprints.in</p>
          </div>
        </div>
      </div>
    </div>
  );
}
