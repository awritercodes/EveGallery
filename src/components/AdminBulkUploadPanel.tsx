import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CampusEvent,
  ClubLogoRecord,
  EVENT_TYPES,
  EventMode,
  EventStatus,
  EventType,
  FeeType,
} from '../types/evegallery';
import { findDuplicateEvents } from '../utils/duplicateCheck';
import { formatFeePill } from '../utils/eventUtils';
import { compressImageMax1200 } from '../utils/imageCompress';
import { extractPosterFromSource } from '../utils/posterExtractor';

interface AdminBulkUploadPanelProps {
  existingEvents: CampusEvent[];
  clubLogos?: ClubLogoRecord[];
  autoExtractDefault?: boolean;
  onSaveEvent: (
    data: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
    editingId?: string,
    overrideStatus?: EventStatus
  ) => Promise<EventStatus>;
}

interface BulkQueueItem {
  queueId: string;
  fileName: string;
  fileRef?: File;
  previewDataUrl: string;
  posterUrl: string;
  status: 'queued' | 'scanning' | 'ready' | 'saved' | 'error';
  scanMessage?: string;
  extractorUsed?: 'gemini' | 'tesseract' | 'none';
  extractorDetail?: string;
  errorMessage?: string;
  savedAs?: EventStatus;
  title: string;
  organizer: string;
  eventType: EventType;
  mode: EventMode;
  startDate: string;
  endDate: string;
  timeString: string;
  registrationDeadline: string;
  venue: string;
  feeType: FeeType;
  feeAmountNRs: string;
  registrationLink: string;
  guidelinesLink: string;
  notes: string;
}

export const AdminBulkUploadPanel: React.FC<AdminBulkUploadPanelProps> = ({
  existingEvents,
  clubLogos = [],
  autoExtractDefault = false,
  onSaveEvent,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<BulkQueueItem[]>([]);
  const [autoExtractOnUpload, setAutoExtractOnUpload] = useState(autoExtractDefault);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);

  const updateItem = (queueId: string, patch: Partial<BulkQueueItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.queueId === queueId ? { ...item, ...patch } : item))
    );
  };

  const runExtractForItem = async (
    queueId: string,
    source: File | string,
    fallbackTitle: string,
    shouldUpload: boolean,
    fixedPosterUrl?: string
  ) => {
    updateItem(queueId, {
      status: 'scanning',
      errorMessage: undefined,
      scanMessage: 'Compressing & extracting details (AI)...',
    });

    try {
      const result = await extractPosterFromSource(source, {
        shouldUpload,
        fixedPosterUrl,
        clubLogos,
        onPhase: (phase) => {
          updateItem(queueId, {
            scanMessage:
              phase === 'gemini'
                ? 'Extracting with Gemini AI...'
                : 'Running browser Tesseract OCR fallback...',
          });
        },
        onOcrProgress: (pct) => {
          updateItem(queueId, {
            scanMessage: `Running browser Tesseract OCR fallback (${pct}%)...`,
          });
        },
      });

      const ex = result.extracted;
      updateItem(queueId, {
        status: 'ready',
        previewDataUrl: result.previewDataUrl,
        posterUrl: result.posterUrl || fixedPosterUrl || '',
        extractorUsed: result.extractorUsed,
        extractorDetail: `${result.extractorDetail} — verify fields`,
        scanMessage: undefined,
        title: ex.title || fallbackTitle,
        organizer: ex.organizer || 'Campus Club',
        eventType: EVENT_TYPES.includes(ex.eventType) ? ex.eventType : 'Other',
        mode: ex.mode === 'Online' ? 'Online' : 'In-Person',
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(ex.startDate) ? ex.startDate : '2026-12-15',
        endDate: /^\d{4}-\d{2}-\d{2}$/.test(ex.endDate) ? ex.endDate : '',
        timeString: ex.timeString || '10:00 AM – 04:00 PM',
        registrationDeadline: ex.registrationDeadline || '',
        venue: ex.venue || '',
        feeType: ex.feeType,
        feeAmountNRs:
          ex.feeType === 'paid' && ex.feeAmountNRs !== null ? String(ex.feeAmountNRs) : '',
        registrationLink: ex.registrationLink || '',
        guidelinesLink: ex.guidelinesLink || '',
        notes: ex.notes || '',
      });
    } catch (err) {
      updateItem(queueId, {
        status: 'error',
        scanMessage: undefined,
        errorMessage:
          err instanceof Error ? err.message : 'Extraction failed for this poster.',
      });
    }
  };

  const attachManualFile = async (queueId: string, file: File) => {
    updateItem(queueId, {
      status: 'scanning',
      scanMessage: 'Attaching compressed poster image...',
    });
    try {
      const compressed = await compressImageMax1200(file, 1200, 0.85);
      let uploadedUrl = compressed.dataUrl;
      try {
        const upRes = await fetch('/api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: compressed.dataUrl,
            mimeType: compressed.mimeType,
          }),
        });
        if (upRes.ok) {
          const upJson = await upRes.json();
          if (upJson?.url) uploadedUrl = upJson.url;
        }
      } catch {
        // Offline fallback keeps compressed data URL
      }

      updateItem(queueId, {
        status: 'ready',
        previewDataUrl: compressed.dataUrl,
        posterUrl: uploadedUrl,
        extractorUsed: 'none',
        extractorDetail: 'Attached for manual entry',
        scanMessage: undefined,
      });
    } catch (err) {
      updateItem(queueId, {
        status: 'error',
        scanMessage: undefined,
        errorMessage: err instanceof Error ? err.message : 'Failed to attach poster.',
      });
    }
  };

  const handleFilesChosen = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const validFiles = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') && f.size <= 12 * 1024 * 1024
    );
    if (validFiles.length === 0) return;

    const newEntries: BulkQueueItem[] = validFiles.map((file, idx) => ({
      queueId: `bulk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      fileName: file.name,
      fileRef: file,
      previewDataUrl: '',
      posterUrl: '',
      status: 'queued',
      title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
      organizer: '',
      eventType: 'Hackathon',
      mode: 'In-Person',
      startDate: '2026-12-15',
      endDate: '',
      timeString: '10:00 AM – 04:00 PM',
      registrationDeadline: '',
      venue: '',
      feeType: 'free',
      feeAmountNRs: '',
      registrationLink: '',
      guidelinesLink: '',
      notes: '',
    }));

    setItems((prev) => [...prev, ...newEntries]);
    setIsProcessingQueue(true);

    try {
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        const entry = newEntries[i];
        if (autoExtractOnUpload) {
          await runExtractForItem(entry.queueId, file, entry.title, true);
        } else {
          await attachManualFile(entry.queueId, file);
        }
      }
    } finally {
      setIsProcessingQueue(false);
    }
  };

  const handleExtractAllPending = async () => {
    const candidates = items.filter(
      (item) =>
        item.status === 'ready' && item.extractorUsed !== 'gemini' && Boolean(item.previewDataUrl)
    );
    if (candidates.length === 0) return;
    setIsProcessingQueue(true);
    try {
      for (const item of candidates) {
        await runExtractForItem(
          item.queueId,
          item.previewDataUrl,
          item.title,
          false,
          item.posterUrl
        );
      }
    } finally {
      setIsProcessingQueue(false);
    }
  };

  const handleSaveOne = async (item: BulkQueueItem, targetStatus: EventStatus) => {
    if (!item.title.trim() || !item.organizer.trim() || !item.startDate.trim()) {
      updateItem(item.queueId, {
        errorMessage: 'Title, Organizer, and Start Date are required before saving.',
      });
      return;
    }
    const feeAmt = item.feeType === 'paid' ? Number(item.feeAmountNRs) : null;
    try {
      const savedStatus = await onSaveEvent(
        {
          title: item.title.trim(),
          organizingClub: item.organizer.trim(),
          eventType: item.eventType,
          mode: item.mode,
          date: item.startDate.trim(),
          endDate: item.endDate.trim() || undefined,
          time: item.timeString.trim() || '10:00 AM – 04:00 PM',
          registrationDeadline: item.registrationDeadline.trim() || undefined,
          fee: formatFeePill(
            item.feeType,
            feeAmt !== null && Number.isFinite(feeAmt) ? feeAmt : null
          ),
          venue: item.venue.trim() || undefined,
          registerUrl: item.registrationLink.trim() || undefined,
          guidelinesUrl: item.guidelinesLink.trim() || undefined,
          posterUrl: item.posterUrl.trim() || undefined,
          description: item.notes.trim() ? item.notes.trim().slice(0, 1200) : undefined,
          notes: item.notes.trim() || undefined,
        },
        undefined,
        targetStatus
      );
      updateItem(item.queueId, {
        status: 'saved',
        savedAs: savedStatus,
        errorMessage: undefined,
      });
    } catch (err) {
      updateItem(item.queueId, {
        errorMessage: err instanceof Error ? err.message : 'Failed to save event.',
      });
    }
  };

  const handleApproveAllReady = async () => {
    const readyItems = items.filter((item) => item.status === 'ready');
    for (const item of readyItems) {
      await handleSaveOne(item, 'approved');
    }
  };

  const readyCount = items.filter((item) => item.status === 'ready').length;

  return (
    <section className="bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#262630] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#15141B]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#F43F5E]" />
            <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
              Bulk Poster Upload
            </h2>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            Select multiple posters to enter manually in batch (default), or opt in to AI/OCR
            extraction (may make mistakes).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-full bg-[#0A0A0C] border border-[#262630] text-xs text-[#A1A1AA] cursor-pointer">
            <input
              type="checkbox"
              checked={autoExtractOnUpload}
              onChange={(e) => setAutoExtractOnUpload(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#F43F5E] rounded cursor-pointer"
            />
            <span>Auto-extract (may make mistakes)</span>
          </label>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void handleFilesChosen(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          {items.some((i) => i.status === 'ready' && i.extractorUsed === 'none') && (
            <button
              type="button"
              disabled={isProcessingQueue}
              onClick={() => void handleExtractAllPending()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#FDA4AF] bg-[#0A0A0C] border border-[#F43F5E]/45 hover:border-[#F43F5E] rounded-full transition-colors disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
              <span>Extract All (may make mistakes)</span>
            </button>
          )}
          {readyCount > 1 && (
            <button
              type="button"
              disabled={isProcessingQueue}
              onClick={() => void handleApproveAllReady()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 text-xs font-semibold text-[#0A0A0C] bg-[#10B981] hover:bg-[#34D399] rounded-full transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Publish All Ready ({readyCount})</span>
            </button>
          )}
          <button
            type="button"
            disabled={isProcessingQueue}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Select Multiple Posters</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className="m-5 border border-dashed border-[#3F3F4E] hover:border-[#F43F5E] rounded-2xl p-6 text-center cursor-pointer bg-[#0A0A0C] transition-colors"
        >
          <p className="text-xs font-semibold text-[#F4F4F6]">
            Click to queue multiple poster images (PNG, JPEG, WebP)
          </p>
          <p className="text-[11px] text-[#71717A] mt-1">
            Posters attach immediately for fast manual entry unless auto-extract is toggled on.
          </p>
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {items.map((item) => {
            const duplicates = findDuplicateEvents(
              item.title,
              item.startDate,
              existingEvents
            );

            return (
              <div
                key={item.queueId}
                className="bg-[#0A0A0C] border border-[#262630] rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.status === 'scanning' && (
                      <Loader2 className="w-4 h-4 text-[#F43F5E] animate-spin shrink-0" />
                    )}
                    {item.status === 'ready' && item.extractorUsed === 'gemini' && (
                      <Sparkles className="w-4 h-4 text-[#10B981] shrink-0" />
                    )}
                    {item.status === 'ready' && item.extractorUsed === 'tesseract' && (
                      <Cpu className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    )}
                    {item.status === 'saved' && (
                      <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-[#F4F4F6] truncate">
                      {item.fileName}
                    </span>
                    <span className="text-[11px] text-[#A1A1AA]">
                      {item.scanMessage ||
                        (item.status === 'saved'
                          ? `Saved as ${item.savedAs}`
                          : item.extractorDetail || item.status)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => prev.filter((x) => x.queueId !== item.queueId))
                    }
                    aria-label={`Remove ${item.fileName}`}
                    className="p-1.5 text-[#71717A] hover:text-[#F43F5E] rounded-full hover:bg-[#131318]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {duplicates.length > 0 && item.status !== 'saved' && (
                  <div className="p-2.5 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 text-xs text-[#FBBF24] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Similar event already exists: <strong>{duplicates[0].title}</strong> on{' '}
                      {duplicates[0].date}
                    </span>
                  </div>
                )}

                {item.errorMessage && (
                  <div className="p-2.5 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/35 text-xs text-[#FDA4AF]">
                    {item.errorMessage}
                  </div>
                )}

                {(item.status === 'ready' || item.status === 'error') && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {item.previewDataUrl && (
                      <img
                        src={item.previewDataUrl}
                        alt={item.title}
                        className="lg:col-span-2 w-24 h-32 object-cover rounded-xl border border-[#262630]"
                      />
                    )}
                    <div className="lg:col-span-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => updateItem(item.queueId, { title: e.target.value })}
                        placeholder="Event Title *"
                        className="sm:col-span-2 h-9 px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                      <input
                        type="text"
                        value={item.organizer}
                        onChange={(e) => updateItem(item.queueId, { organizer: e.target.value })}
                        placeholder="Organizing Club *"
                        className="h-9 px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                      <input
                        type="date"
                        value={item.startDate}
                        onChange={(e) => updateItem(item.queueId, { startDate: e.target.value })}
                        className="h-9 px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                      />
                      <select
                        value={item.mode}
                        onChange={(e) =>
                          updateItem(item.queueId, { mode: e.target.value as EventMode })
                        }
                        className="h-9 px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      >
                        <option value="In-Person">In-Person</option>
                        <option value="Online">Online</option>
                      </select>
                      <select
                        value={item.eventType}
                        onChange={(e) =>
                          updateItem(item.queueId, {
                            eventType: e.target.value as EventType,
                          })
                        }
                        className="h-9 px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      >
                        {EVENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <div className="sm:col-span-3 flex flex-wrap items-center justify-end gap-2 pt-1">
                        {item.previewDataUrl && (
                          <button
                            type="button"
                            disabled={isProcessingQueue}
                            onClick={() =>
                              void runExtractForItem(
                                item.queueId,
                                item.previewDataUrl,
                                item.title,
                                false,
                                item.posterUrl
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#FDA4AF] bg-[#131318] border border-[#F43F5E]/40 hover:border-[#F43F5E] disabled:opacity-50"
                          >
                            <Sparkles className="w-3 h-3 text-[#F43F5E]" />
                            <span>Extract details (may make mistakes)</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSaveOne(item, 'pending_approval')}
                          className="px-3.5 py-1.5 rounded-full text-xs font-medium text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#F59E0B]"
                        >
                          Save to Queue
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveOne(item, 'approved')}
                          className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#0A0A0C] bg-[#10B981] hover:bg-[#34D399]"
                        >
                          Approve &amp; Publish
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
