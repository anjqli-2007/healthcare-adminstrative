import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import { runDocumentExtraction } from '../lib/api';
import { createDocumentRecord, reviewDocumentRecord } from '../lib/firestoreService';
import type { AdminDocumentRecord, DocumentExtractionResponse } from '../types';
import { ConfidenceText, StatusText } from './StatusText';

interface DocumentsViewProps {
  user: User;
  documents: AdminDocumentRecord[];
  onNotify: (msg: string) => void;
}

const SAMPLE_REFERRAL_TEXT = `REFERRAL LETTER — VALLEY VIEW PRIMARY CARE
Patient Name: Priya Nair
Referring Physician: Dr. Maya Patel
Specialty Department: Endocrinology
Effective Date: 2026-12-20
Insurance Provider: UnitedHealthcare Open
Authorization Code: AUTH-77219-UHC
Note: Policy number not included on fax cover sheet.`;

export function DocumentsView({ user, documents, onNotify }: DocumentsViewProps) {
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('text/plain');
  const [base64Data, setBase64Data] = useState<string | undefined>(undefined);
  const [rawText, setRawText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DocumentExtractionResponse | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<AdminDocumentRecord | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Please choose a file under 4 MB.');
      return;
    }
    setError(null);
    setFileName(file.name);
    setMimeType(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      setBase64Data(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(file);
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!base64Data && rawText.trim().length < 5) {
      setError('Upload an image/PDF or paste document text to extract.');
      return;
    }
    setExtracting(true);
    setError(null);
    setPreview(null);
    try {
      const res = await runDocumentExtraction({
        fileName: fileName || 'pasted_admin_document.txt',
        mimeType: base64Data ? mimeType : 'text/plain',
        base64Data,
        rawText: base64Data ? undefined : rawText,
      });
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract document.');
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveExtracted = async () => {
    if (!preview) return;
    setSaving(true);
    setError(null);
    try {
      await createDocumentRecord(user, {
        patientName: preview.patientName,
        fileName: fileName || 'pasted_admin_document.txt',
        mimeType: base64Data ? mimeType : 'text/plain',
        docType: preview.docType,
        summary: preview.summary,
        extractedFields: preview.extractedFields,
        exceptionFlags: preview.exceptionFlags,
        confidence: preview.confidence,
      });
      setPreview(null);
      setBase64Data(undefined);
      setFileName('');
      setRawText('');
      onNotify('Extracted metadata saved for human review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save extracted metadata.');
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (docRec: AdminDocumentRecord, status: 'verified' | 'rejected') => {
    try {
      await reviewDocumentRecord(user, docRec, status, reviewNotes);
      setSelectedDoc(null);
      setReviewNotes('');
      onNotify(`Document marked ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update document status.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Document Processing
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Extract structured fields from insurance cards, referrals, invoices, and authorization
          notices. Only parsed metadata is stored — raw files are never retained in the database.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Upload / Paste Intake Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="h-32 relative bg-slate-100 overflow-hidden">
            <img
              src="/src/assets/images/clinical_intake_desk_1798018068602.jpg"
              alt="Minimalist medical intake folder and stationery"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-900/55 to-transparent" />
            <p className="absolute bottom-3 left-5 text-xs font-medium text-white">
              Multimodal extraction · PNG, JPEG, WEBP, PDF, or text
            </p>
          </div>

          <form onSubmit={handleExtract} className="p-6 space-y-4">
            <label className="block border border-dashed border-slate-300 hover:border-teal-600 rounded-lg p-4 text-center cursor-pointer transition-colors bg-slate-50/70">
              <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
              <span className="text-xs font-medium text-slate-700 block">
                {fileName && base64Data ? fileName : 'Choose an insurance card, invoice, or PDF'}
              </span>
              <span className="text-[11px] text-slate-500">Max 4 MB · processed in memory</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">Or paste document text</label>
                <button
                  type="button"
                  onClick={() => {
                    setBase64Data(undefined);
                    setFileName('valley_view_referral.txt');
                    setRawText(SAMPLE_REFERRAL_TEXT);
                  }}
                  className="text-xs text-teal-700 hover:text-teal-800 font-medium"
                >
                  Load sample referral
                </button>
              </div>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => {
                  setBase64Data(undefined);
                  setRawText(e.target.value);
                }}
                placeholder="Paste referral fax text, billing notice, or policy summary..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
              />
            </div>

            {error && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={extracting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {extracting ? 'Extracting fields...' : 'Extract Structured Fields'}
            </button>

            {preview && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-teal-700">{preview.docType}</span>
                  <ConfidenceText level={preview.confidence} />
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{preview.summary}</p>
                {preview.exceptionFlags.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-900">
                    {preview.exceptionFlags.join(' · ')}
                  </div>
                )}
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {Object.entries(preview.extractedFields || {})
                    .filter(([, v]) => v && String(v).trim())
                    .map(([k, v]) => (
                      <div key={k} className="py-1 border-b border-slate-100">
                        <dt className="text-slate-500">{k.replace(/([A-Z])/g, ' $1')}</dt>
                        <dd className="font-medium text-slate-900 break-words">{String(v)}</dd>
                      </div>
                    ))}
                </dl>
                <button
                  type="button"
                  onClick={handleSaveExtracted}
                  disabled={saving}
                  className="w-full px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  {saving ? 'Saving...' : 'Save to Document Queue'}
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Processed Documents Table */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Extracted Document Queue</h2>
          </div>
          {documents.length === 0 ? (
            <div className="p-12 text-center">
              <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-900">No documents processed yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Upload a file or try the sample referral on the left to test extraction.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {documents.map((d) => (
                <li key={d.id} className="p-5 hover:bg-slate-50/70 transition-colors space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900">{d.docType}</span>
                        <span aria-hidden="true">·</span>
                        <ConfidenceText level={d.confidence} />
                      </div>
                      <p className="text-sm font-medium text-slate-900 mt-0.5 truncate">
                        {d.patientName || d.fileName}
                      </p>
                      <p className="text-xs text-slate-500 font-mono truncate">{d.fileName}</p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <StatusText status={d.reviewStatus} />
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDoc(d);
                            setReviewNotes(d.reviewerNotes || '');
                          }}
                          className="text-xs font-medium text-teal-700 hover:text-teal-800"
                        >
                          Inspect
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{d.summary}</p>
                  {d.exceptionFlags.length > 0 && (
                    <p className="text-xs text-amber-700 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{d.exceptionFlags[0]}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Inspect / Verify Modal */}
      {selectedDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{selectedDoc.docType}</h2>
                <p className="text-xs text-slate-500 font-mono">{selectedDoc.fileName}</p>
              </div>
              <StatusText status={selectedDoc.reviewStatus} />
            </div>

            <p className="text-sm text-slate-700">{selectedDoc.summary}</p>

            <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {Object.entries(selectedDoc.extractedFields || {}).map(([k, v]) => (
                <div key={k} className="py-1.5 border-b border-slate-100">
                  <dt className="text-xs text-slate-500">{k.replace(/([A-Z])/g, ' $1')}</dt>
                  <dd className="text-slate-900 font-medium break-words">{String(v)}</dd>
                </div>
              ))}
            </dl>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reviewer Notes</label>
              <textarea
                rows={2}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                maxLength={800}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleReview(selectedDoc, 'rejected')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-lg"
              >
                <XCircle className="w-4 h-4" />
                Reject
              </button>
              <button
                type="button"
                onClick={() => handleReview(selectedDoc, 'verified')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <CheckCircle2 className="w-4 h-4" />
                Mark Verified
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
