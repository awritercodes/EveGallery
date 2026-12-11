import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  FileEdit,
  ImagePlus,
  Loader2,
  RefreshCw,
  Shapes,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { isLocalSandboxActive } from '../lib/localSandbox';
import {
  CampusEvent,
  ClubLogoRecord,
  EVENT_TYPES,
  EventMode,
  EventStatus,
  EventType,
  ExtractedPosterResult,
  FeeType,
  LogoMatchCandidate,
} from '../types/evegallery';
import { findDuplicateEvents } from '../utils/duplicateCheck';
import { formatFeePill } from '../utils/eventUtils';
import { compressImageMax1200 } from '../utils/imageCompress';
import { runTesseractPosterOcr } from '../utils/ocrFallback';
import {
  extractPosterFromSource,
  OFFLINE_MOCK_EXTRACTION,
} from '../utils/posterExtractor';
import { resolveClubLogoSrc } from '../utils/svgLogoUtils';

interface UploadPosterModalProps {
  isOpen: boolean;
  editingEvent: CampusEvent | null;
  existingEvents?: CampusEvent[];
  clubLogos?: ClubLogoRecord[];
  initialMode?: 'ai' | 'manual';
  autoExtractDefault?: boolean;
  isAdmin: boolean;
  isSignedIn?: boolean;
  onClose: () => void;
  onInspectExistingEvent?: (event: CampusEvent) => void;
  onOpenLogoManager?: () => void;
  onSaveEvent: (
    data: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
    editingId?: string,
    overrideStatus?: EventStatus
  ) => Promise<EventStatus>;
}

type ExtractorKind = 'none' | 'gemini' | 'tesseract';

const SAMPLE_POSTERS = [
  {
    id: 'hackathon',
    label: 'Hackathon Poster',
    url: '/src/assets/images/poster_sample_hackathon_1796827639341.jpg',
  },
  {
    id: 'twc2027',
    label: 'Zerone TWC 2027',
    url: '/assets/aistudio/image_16da4f7c.png',
  },
  {
    id: 'oawc2027',
    label: 'Zerone OAWC 2027',
    url: '/assets/aistudio/image_feae8d59.png',
  },
] as const;

const SAMPLE_POSTER_URL = SAMPLE_POSTERS[0].url;

function parseFeeString(feeStr: string): { feeType: FeeType; feeAmountNRs: string } {
  const trimmed = (feeStr ?? '').trim();
  if (!trimmed || trimmed === '---') {
    return { feeType: 'unspecified', feeAmountNRs: '' };
  }
  if (trimmed.toLowerCase() === 'free') {
    return { feeType: 'free', feeAmountNRs: '' };
  }
  const numMatch = trimmed.match(/(\d[\d,]*)/);
  if (numMatch) {
    return {
      feeType: 'paid',
      feeAmountNRs: numMatch[1].replace(/,/g, ''),
    };
  }
  return { feeType: 'unspecified', feeAmountNRs: '' };
}

export const UploadPosterModal: React.FC<UploadPosterModalProps> = ({
  isOpen,
  editingEvent,
  existingEvents = [],
  clubLogos = [],
  initialMode = 'manual',
  autoExtractDefault = false,
  isAdmin,
  isSignedIn: _isSignedIn = false,
  onClose,
  onInspectExistingEvent,
  onOpenLogoManager,
  onSaveEvent,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [entryMode, setEntryMode] = useState<'ai' | 'manual'>(
    autoExtractDefault ? 'ai' : initialMode
  );
  const [adminPublishTarget, setAdminPublishTarget] = useState<'approved' | 'pending_approval'>(
    'approved'
  );
  const [attachingManualPoster, setAttachingManualPoster] = useState(false);

  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [eventType, setEventType] = useState<EventType>('Hackathon');
  const [mode, setMode] = useState<EventMode>('In-Person');
  const [startDate, setStartDate] = useState('2026-12-15');
  const [endDate, setEndDate] = useState('');
  const [timeString, setTimeString] = useState('10:00 AM – 04:00 PM');
  const [registrationDeadline, setRegistrationDeadline] = useState('');
  const [venue, setVenue] = useState('');
  const [feeType, setFeeType] = useState<FeeType>('free');
  const [feeAmountNRs, setFeeAmountNRs] = useState('');
  const [registrationLink, setRegistrationLink] = useState('');
  const [guidelinesLink, setGuidelinesLink] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [notes, setNotes] = useState('');

  const [previewSrc, setPreviewSrc] = useState('');
  const [imageDims, setImageDims] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);

  const [scanningPhase, setScanningPhase] = useState<'idle' | 'gemini' | 'tesseract'>('idle');
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [extractorUsed, setExtractorUsed] = useState<ExtractorKind>('none');
  const [extractorDetail, setExtractorDetail] = useState<string | null>(null);
  const [matchedLogoIds, setMatchedLogoIds] = useState<string[]>([]);
  const [logoCandidates, setLogoCandidates] = useState<LogoMatchCandidate[]>([]);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingSubmitted, setPendingSubmitted] = useState(false);
  const [mobilePreviewExpanded, setMobilePreviewExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setPendingSubmitted(false);
    setExtractorUsed('none');
    setExtractorDetail(null);
    setMatchedLogoIds([]);
    setLogoCandidates([]);
    setScanningPhase('idle');
    setOcrProgress(0);
    setMobilePreviewExpanded(false);
    setAttachingManualPoster(false);

    if (editingEvent) {
      setEntryMode('manual');
      setAdminPublishTarget(
        editingEvent.status === 'pending_approval' ? 'approved' : editingEvent.status === 'rejected' ? 'pending_approval' : 'approved'
      );
      setTitle(editingEvent.title);
      setOrganizer(editingEvent.organizingClub);
      setEventType(editingEvent.eventType);
      setMode(editingEvent.mode);
      setStartDate(editingEvent.date);
      setEndDate(editingEvent.endDate ?? '');
      setTimeString(editingEvent.time);
      setRegistrationDeadline(editingEvent.registrationDeadline ?? '');
      setVenue(editingEvent.venue ?? '');
      const parsedFee = parseFeeString(editingEvent.fee);
      setFeeType(parsedFee.feeType);
      setFeeAmountNRs(parsedFee.feeAmountNRs);
      setRegistrationLink(editingEvent.registerUrl ?? '');
      setGuidelinesLink(editingEvent.guidelinesUrl ?? '');
      setPosterUrl(editingEvent.posterUrl ?? '');
      setPreviewSrc(editingEvent.posterUrl ?? '');
      setNotes(editingEvent.notes || editingEvent.description || '');
      setImageDims('');
    } else {
      setEntryMode(autoExtractDefault ? 'ai' : initialMode);
      setAdminPublishTarget('approved');
      setTitle('');
      setOrganizer('');
      setEventType('Hackathon');
      setMode('In-Person');
      setStartDate('2026-12-15');
      setEndDate('');
      setTimeString('10:00 AM – 04:00 PM');
      setRegistrationDeadline('');
      setVenue('');
      setFeeType('free');
      setFeeAmountNRs('');
      setRegistrationLink('');
      setGuidelinesLink('');
      setPosterUrl('');
      setPreviewSrc('');
      setNotes('');
      setImageDims('');
    }
  }, [isOpen, editingEvent, initialMode, autoExtractDefault]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const duplicateMatches = useMemo(() => {
    if (!isOpen) return [];
    return findDuplicateEvents(title, startDate, existingEvents, editingEvent?.id);
  }, [isOpen, title, startDate, existingEvents, editingEvent?.id]);

  if (!isOpen) return null;

  const applyExtractedResult = (res: ExtractedPosterResult) => {
    if (res.title) setTitle(res.title);
    if (res.organizer) setOrganizer(res.organizer);
    if (res.eventType && EVENT_TYPES.includes(res.eventType)) {
      setEventType(res.eventType);
    }
    if (res.mode === 'Online' || res.mode === 'In-Person') {
      setMode(res.mode);
    }
    if (res.startDate && /^\d{4}-\d{2}-\d{2}$/.test(res.startDate)) {
      setStartDate(res.startDate);
    }
    if (res.endDate && /^\d{4}-\d{2}-\d{2}$/.test(res.endDate)) {
      setEndDate(res.endDate);
    } else if (res.endDate === '') {
      setEndDate('');
    }
    if (res.timeString) setTimeString(res.timeString);
    if (res.registrationDeadline !== undefined) {
      setRegistrationDeadline(res.registrationDeadline);
    }
    if (res.venue) setVenue(res.venue);

    if (res.feeType === 'free' || res.feeType === 'paid' || res.feeType === 'unspecified') {
      setFeeType(res.feeType);
      setFeeAmountNRs(
        res.feeType === 'paid' && res.feeAmountNRs !== null && res.feeAmountNRs !== undefined
          ? String(res.feeAmountNRs)
          : ''
      );
    }

    if (res.registrationLink !== undefined) setRegistrationLink(res.registrationLink);
    if (res.guidelinesLink !== undefined) setGuidelinesLink(res.guidelinesLink);
    if (res.notes !== undefined) setNotes(res.notes);
    setMatchedLogoIds(res.matchedLogoIds ?? []);
    setLogoCandidates(res.logoMatchCandidates ?? []);
  };

  const applyOfflineMockExtraction = (reason?: string) => {
    applyExtractedResult(OFFLINE_MOCK_EXTRACTION);
    setExtractorUsed('tesseract');
    setExtractorDetail(
      reason
        ? `Offline Sandbox Mock Extraction (${reason})`
        : 'Offline Sandbox Mock Extraction'
    );
  };

  const runTesseractFallback = async (imageDataUrl: string, reason?: string) => {
    setScanningPhase('tesseract');
    setOcrProgress(0);
    setErrorMessage(null);
    try {
      const { extracted } = await runTesseractPosterOcr(
        imageDataUrl,
        (pct) => {
          setOcrProgress(pct);
        },
        [],
        clubLogos
      );
      applyExtractedResult(extracted);
      setExtractorUsed('tesseract');
      setExtractorDetail(
        reason
          ? `Fallback: Extracted in-browser via Tesseract.js (${reason})`
          : 'Fallback: Extracted in-browser via Tesseract.js'
      );
    } catch (ocrErr) {
      if (!import.meta.env.PROD && isLocalSandboxActive()) {
        applyOfflineMockExtraction('Offline OCR unavailable; populated mock sample');
      } else {
        setErrorMessage(
          ocrErr instanceof Error ? ocrErr.message : 'Browser OCR failed to read this poster.'
        );
      }
    } finally {
      setScanningPhase('idle');
    }
  };

  const processPosterImage = async (
    source: File | Blob | string,
    shouldUpload = true,
    fixedPosterUrl?: string
  ) => {
    setErrorMessage(null);
    setPendingSubmitted(false);
    setScanningPhase('gemini');
    setExtractorUsed('none');
    setExtractorDetail(null);

    try {
      const result = await extractPosterFromSource(source, {
        shouldUpload,
        fixedPosterUrl,
        clubLogos,
        onPhase: (phase) => setScanningPhase(phase),
        onOcrProgress: (pct) => setOcrProgress(pct),
      });

      setPreviewSrc(result.previewDataUrl);
      setImageDims(result.imageDims);
      if (result.posterUrl) {
        setPosterUrl(result.posterUrl);
      }
      applyExtractedResult(result.extracted);
      setExtractorUsed(result.extractorUsed);
      setExtractorDetail(result.extractorDetail);
    } catch (err) {
      try {
        const compressed = await compressImageMax1200(source, 1200, 0.85);
        setPreviewSrc(compressed.dataUrl);
        setImageDims(`${compressed.width}×${compressed.height}px`);
      } catch {
        // Ignore preview error if compression failed
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to extract poster metadata.'
      );
    } finally {
      setScanningPhase('idle');
    }
  };

  const attachManualPosterImage = async (file: File) => {
    setErrorMessage(null);
    setAttachingManualPoster(true);
    try {
      const compressed = await compressImageMax1200(file, 1200, 0.85);
      setPreviewSrc(compressed.dataUrl);
      setImageDims(`${compressed.width}×${compressed.height}px`);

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
          if (upJson?.url) {
            setPosterUrl(upJson.url);
            return;
          }
        }
      } catch {
        // Fallback below if /api/upload-image is unavailable offline
      }
      setPosterUrl(compressed.dataUrl);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to attach poster image.'
      );
    } finally {
      setAttachingManualPoster(false);
    }
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please select a PNG, JPEG, or WebP poster image.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setErrorMessage('Source image must be under 12 MB.');
      return;
    }
    if (entryMode === 'manual') {
      void attachManualPosterImage(file);
      return;
    }
    void processPosterImage(file, true);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelected(e.dataTransfer.files?.[0]);
  };

  const attachSamplePosterManually = async (sampleUrl: string = SAMPLE_POSTER_URL) => {
    setErrorMessage(null);
    setAttachingManualPoster(true);
    try {
      const resp = await fetch(sampleUrl);
      const blob = await resp.blob();
      const compressed = await compressImageMax1200(blob, 1200, 0.85);
      setPreviewSrc(compressed.dataUrl);
      setImageDims(`${compressed.width}×${compressed.height}px`);
      setPosterUrl(sampleUrl);
    } catch {
      setErrorMessage('Could not load sample festival poster.');
    } finally {
      setAttachingManualPoster(false);
    }
  };

  const handleSamplePoster = async (sampleUrl: string = SAMPLE_POSTER_URL) => {
    if (entryMode === 'manual') {
      await attachSamplePosterManually(sampleUrl);
      return;
    }
    try {
      const resp = await fetch(sampleUrl);
      const blob = await resp.blob();
      await processPosterImage(blob, false, sampleUrl);
    } catch {
      setErrorMessage('Could not load sample festival poster.');
    }
  };

  const resetFormFields = () => {
    setTitle('');
    setOrganizer('');
    setEventType('Hackathon');
    setMode('In-Person');
    setStartDate('2026-12-15');
    setEndDate('');
    setTimeString('10:00 AM – 04:00 PM');
    setRegistrationDeadline('');
    setVenue('');
    setFeeType('free');
    setFeeAmountNRs('');
    setRegistrationLink('');
    setGuidelinesLink('');
    setNotes('');
    setMatchedLogoIds([]);
    setLogoCandidates([]);
    setExtractorUsed('none');
    setExtractorDetail(null);
  };

  const handleRetryTesseract = async () => {
    if (!previewSrc) return;
    await runTesseractFallback(previewSrc);
  };

  const formatFinalFee = (): string => {
    const amt = feeType === 'paid' ? Number(feeAmountNRs) : null;
    return formatFeePill(feeType, Number.isFinite(amt) ? amt : null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!title.trim() || !organizer.trim() || !startDate.trim() || !timeString.trim()) {
      setErrorMessage('Event Title, Organizer, Start Date, and Time are required.');
      return;
    }
    if (feeType === 'paid' && (!feeAmountNRs.trim() || Number(feeAmountNRs) < 0)) {
      setErrorMessage('Enter a valid registration fee amount in NRs, or choose Free / ---.');
      return;
    }

    setSaving(true);
    try {
      const targetStatus: EventStatus = isAdmin
        ? editingEvent?.status === 'pending_approval'
          ? 'approved'
          : adminPublishTarget
        : 'pending_approval';

      const finalStatus = await onSaveEvent(
        {
          title: title.trim(),
          organizingClub: organizer.trim(),
          eventType,
          mode,
          date: startDate.trim(),
          endDate: endDate.trim() || undefined,
          time: timeString.trim(),
          registrationDeadline: registrationDeadline.trim() || undefined,
          fee: formatFinalFee(),
          venue: venue.trim() || undefined,
          registerUrl: registrationLink.trim() || undefined,
          guidelinesUrl: guidelinesLink.trim() || undefined,
          posterUrl: posterUrl.trim() || undefined,
          description: notes.trim() ? notes.trim().slice(0, 1200) : undefined,
          notes: notes.trim() || undefined,
        },
        editingEvent?.id,
        targetStatus
      );

      if (finalStatus === 'pending_approval' && !isAdmin) {
        setPendingSubmitted(true);
      } else {
        onClose();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to submit event record.'
      );
    } finally {
      setSaving(false);
    }
  };

  const isScanning = scanningPhase !== 'idle';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-stretch justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={editingEvent ? 'Edit Event Drawer' : 'Event & Poster Entry Drawer'}
    >
      <div
        className="w-full md:max-w-5xl h-[96dvh] md:h-full bg-[#131318] border-t md:border-t-0 md:border-l border-[#262630] rounded-t-3xl md:rounded-t-none md:rounded-l-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Sheet Drag Handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 bg-[#0E0E12] shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-[#3F3F4E]" />
        </div>

        {/* Drawer Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 md:py-4 border-b border-[#262630] bg-[#0E0E12] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {entryMode === 'manual' ? (
              <FileEdit className="w-4 h-4 text-[#F59E0B] shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#F43F5E] shrink-0" />
            )}
            <h2 className="font-mona text-lg sm:text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6] truncate">
              {editingEvent
                ? 'Edit Campus Event'
                : entryMode === 'manual'
                  ? 'Add Event & Poster'
                  : 'Extract Details from Poster'}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Entry mode"
              className="inline-flex items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full"
            >
              <button
                type="button"
                onClick={() => setEntryMode('manual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                  entryMode === 'manual'
                    ? 'bg-[#F59E0B] text-[#0A0A0C]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                <FileEdit className="w-3 h-3" />
                <span>Manual Entry</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('ai')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                  entryMode === 'ai'
                    ? 'bg-[#F43F5E] text-white'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto-Extract</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 flex items-center justify-center p-2 text-[#A1A1AA] hover:text-white rounded-full hover:bg-[#262630] transition-colors shrink-0"
            >
              <X className="w-5 h-5 md:w-4 md:h-4" />
            </button>
          </div>
        </div>

        {/* Public Submission Confirmation State */}
        {pendingSubmitted ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="max-w-md w-full bg-[#0A0A0C] border border-[#F59E0B]/40 rounded-2xl p-7 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-[#F59E0B] mx-auto" />
              <h3 className="font-mona text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                Awaiting Admin Review
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Your event <strong className="text-[#F4F4F6]">{title}</strong> has been saved with{' '}
                <span className="px-2 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#FBBF24] text-xs font-medium">
                  pending_approval
                </span>{' '}
                status. It will appear on the public Timeline and Calendar once approved by an Admin.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingSubmitted(false);
                    setTitle('');
                    setOrganizer('');
                    setPreviewSrc('');
                    setPosterUrl('');
                    setNotes('');
                    setExtractorUsed('none');
                    setExtractorDetail(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#262630] hover:bg-[#3F3F4E] rounded-full transition-colors"
                >
                  Upload Another Poster
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
            {/* Extractor Status Banner */}
            {(isScanning || extractorUsed !== 'none' || previewSrc) && (
              <div className="px-4 sm:px-6 py-2.5 border-b border-[#262630] bg-[#0A0A0C] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shrink-0">
                <div className="flex items-center gap-2.5 text-xs">
                  {scanningPhase === 'gemini' && (
                    <>
                      <Loader2 className="w-4 h-4 text-[#F43F5E] animate-spin shrink-0" />
                      <span className="text-[#F4F4F6] font-medium">
                        Extracting poster details (AI)...
                      </span>
                    </>
                  )}
                  {scanningPhase === 'tesseract' && (
                    <>
                      <Loader2 className="w-4 h-4 text-[#F59E0B] animate-spin shrink-0" />
                      <span className="text-[#FBBF24] font-medium tabular-nums">
                        Scanning poster locally... {ocrProgress}%
                      </span>
                    </>
                  )}
                  {scanningPhase === 'idle' && extractorUsed === 'gemini' && (
                    <>
                      <Sparkles className="w-4 h-4 text-[#10B981] shrink-0" />
                      <span className="text-[#34D399] font-medium">
                        {extractorDetail || 'Extracted with Gemini AI'} — may make mistakes; please review fields
                      </span>
                    </>
                  )}
                  {scanningPhase === 'idle' && extractorUsed === 'tesseract' && (
                    <>
                      <Cpu className="w-4 h-4 text-[#F59E0B] shrink-0" />
                      <span className="text-[#FBBF24] font-medium">
                        {extractorDetail || 'Extracted via Tesseract OCR'} — may make mistakes; please review fields
                      </span>
                    </>
                  )}
                  {scanningPhase === 'idle' && extractorUsed === 'none' && previewSrc && (
                    <>
                      <ImagePlus className="w-4 h-4 text-[#F59E0B] shrink-0" />
                      <span className="text-[#A1A1AA]">
                        Poster attached for manual entry. AI extraction was not run.
                      </span>
                    </>
                  )}
                </div>

                {previewSrc && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => void processPosterImage(previewSrc, false, posterUrl)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[36px] md:min-h-0 px-3.5 py-1.5 text-xs font-semibold text-[#FDA4AF] bg-[#131318] border border-[#F43F5E]/45 hover:border-[#F43F5E] rounded-full transition-colors disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
                      <span>Extract details (may make mistakes)</span>
                    </button>
                    {extractorUsed !== 'none' && (
                      <button
                        type="button"
                        disabled={isScanning}
                        onClick={() => void handleRetryTesseract()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] md:min-h-0 px-3 py-1.5 text-xs font-medium text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Retry OCR</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Progress Bar */}
            {scanningPhase === 'tesseract' && (
              <div className="w-full h-1 bg-[#262630] shrink-0">
                <div
                  className="h-full bg-[#F59E0B] transition-all duration-150"
                  style={{ width: `${ocrProgress}%` }}
                />
              </div>
            )}

            {/* Responsive Two-Column (Desktop) / Compact Top Preview + Form (Mobile) */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
                {/* Left / Top Column: Image Dropzone & Collapsible Mobile Preview */}
                <div className="lg:col-span-5 space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                    className="hidden"
                  />

                  {/* Mobile Compact Collapsible Poster Preview when image loaded (< lg) */}
                  {previewSrc && (
                    <div className="lg:hidden bg-[#0A0A0C] border border-[#262630] rounded-2xl p-3 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setMobilePreviewExpanded((prev) => !prev)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[44px]"
                        >
                          <img
                            src={previewSrc}
                            alt="Poster thumbnail"
                            className="w-11 h-14 object-cover rounded-xl border border-[#262630] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                              Poster Preview
                            </div>
                            <div className="text-[11px] text-[#A1A1AA] tabular-nums truncate">
                              {imageDims || 'Tap to expand / collapse'}
                            </div>
                          </div>
                          {mobilePreviewExpanded ? (
                            <ChevronUp className="w-4 h-4 text-[#A1A1AA] shrink-0 ml-auto" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#A1A1AA] shrink-0 ml-auto" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[44px] px-3.5 rounded-full bg-[#131318] border border-[#262630] hover:border-[#F43F5E] text-xs font-semibold text-[#F4F4F6] shrink-0"
                        >
                          Replace
                        </button>
                      </div>

                      {mobilePreviewExpanded && (
                        <img
                          src={previewSrc}
                          alt="Expanded poster preview"
                          className="w-full max-h-72 object-contain rounded-2xl border border-[#262630] bg-[#131318]"
                        />
                      )}
                    </div>
                  )}

                  {/* Desktop Full Dropzone / Mobile Dropzone when no image yet */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className={`${
                      previewSrc ? 'hidden lg:block' : 'block'
                    } relative border border-dashed rounded-2xl p-4 sm:p-5 text-center cursor-pointer transition-colors bg-[#0A0A0C] ${
                      isDragging
                        ? 'border-[#F59E0B] bg-[#F59E0B]/5'
                        : 'border-[#3F3F4E] hover:border-[#F43F5E]'
                    }`}
                  >
                    {previewSrc ? (
                      <div className="space-y-2.5">
                        <img
                          src={previewSrc}
                          alt="Poster preview"
                          className="w-full max-h-[420px] object-contain rounded-2xl border border-[#262630] bg-[#0A0A0C]"
                        />
                        <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                          <span>Click or drop new poster to replace</span>
                          {imageDims && <span className="tabular-nums">{imageDims}</span>}
                        </div>
                      </div>
                    ) : (
                      <div className="py-6 lg:py-14 px-3 space-y-2">
                        {entryMode === 'manual' ? (
                          <ImagePlus className="w-7 h-7 lg:w-8 lg:h-8 text-[#F59E0B] mx-auto" />
                        ) : (
                          <Upload className="w-7 h-7 lg:w-8 lg:h-8 text-[#F43F5E] mx-auto" />
                        )}
                        <div className="text-sm font-semibold text-[#F4F4F6]">
                          {entryMode === 'manual'
                            ? 'Attach Poster Image (Optional)'
                            : 'Tap or Drop Poster to Auto-Extract'}
                        </div>
                        <p className="text-xs text-[#A1A1AA] leading-relaxed">
                          {entryMode === 'manual'
                            ? 'Optional: upload poster artwork or paste a URL below without running AI. Or opt in to extract details anytime.'
                            : 'Compressed to max 1200px wide, scanned via Gemini AI with Tesseract OCR fallback (may make mistakes).'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Manual Poster URL Input & Optional Extractor Trigger */}
                  <div className="bg-[#0A0A0C] border border-[#262630] rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="manual-poster-url"
                        className="text-xs font-medium text-[#A1A1AA]"
                      >
                        Poster Image URL (Optional)
                      </label>
                      {(previewSrc || posterUrl) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewSrc('');
                            setPosterUrl('');
                            setImageDims('');
                            setExtractorUsed('none');
                            setExtractorDetail(null);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FDA4AF] hover:text-[#F43F5E]"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Clear Poster</span>
                        </button>
                      )}
                    </div>
                    <input
                      id="manual-poster-url"
                      type="text"
                      value={posterUrl}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setPosterUrl(nextVal);
                        setPreviewSrc(nextVal.trim());
                        setImageDims('');
                      }}
                      placeholder="https://... or /uploads/poster.jpg (optional)"
                      className="w-full min-h-[40px] px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:border-[#F59E0B]"
                    />
                    {attachingManualPoster && (
                      <div className="flex items-center gap-2 text-xs text-[#FBBF24]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Attaching compressed poster image...</span>
                      </div>
                    )}

                    {/* Optional Extractor Control Panel */}
                    <div className="pt-2 border-t border-[#262630] space-y-2">
                      <label className="flex items-start justify-between gap-3 cursor-pointer">
                        <div className="space-y-0.5">
                          <div className="text-xs font-semibold text-[#F4F4F6]">
                            Auto-extract on upload
                          </div>
                          <div className="text-[11px] text-[#71717A]">
                            Optional AI/OCR extraction (may make mistakes)
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={entryMode === 'ai'}
                          onChange={(e) => setEntryMode(e.target.checked ? 'ai' : 'manual')}
                          aria-label="Extract details automatically on poster upload (may make mistakes)"
                          className="mt-0.5 h-4 w-4 accent-[#F43F5E] rounded cursor-pointer shrink-0"
                        />
                      </label>

                      {previewSrc && (
                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() => void processPosterImage(previewSrc, false, posterUrl)}
                          className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#131318] border border-[#F43F5E]/45 hover:border-[#F43F5E] hover:bg-[#19141C] rounded-full transition-colors disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
                          <span>Extract details (may make mistakes)</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Sample Posters (respects Manual vs Auto-Extract mode) */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-[#A1A1AA]">
                      {entryMode === 'manual'
                        ? 'Or attach a sample festival poster:'
                        : 'Test live extraction with sample posters:'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {SAMPLE_POSTERS.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          disabled={isScanning || attachingManualPoster}
                          onClick={() => void handleSamplePoster(sample.url)}
                          className="min-h-[36px] py-1 px-3 text-xs font-semibold text-[#FBBF24] bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors disabled:opacity-50"
                        >
                          {entryMode === 'manual' ? sample.label : `Scan ${sample.label}`}
                        </button>
                      ))}
                      {!import.meta.env.PROD && isLocalSandboxActive() && entryMode === 'ai' && (
                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() => {
                            if (!previewSrc) setPreviewSrc(SAMPLE_POSTER_URL);
                            applyOfflineMockExtraction('Local Sandbox Sample');
                          }}
                          className="min-h-[36px] py-1 px-3 text-xs font-semibold text-[#34D399] bg-[#0A0A0C] border border-[#10B981]/40 hover:border-[#10B981] rounded-full transition-colors disabled:opacity-50"
                        >
                          Use Offline Mock Sample
                        </button>
                      )}
                    </div>
                  </div>

                  {errorMessage && (
                    <div className="p-3.5 bg-[#F43F5E]/10 border border-[#F43F5E]/35 rounded-2xl text-xs text-[#FDA4AF]">
                      {errorMessage}
                    </div>
                  )}

                  {!isAdmin && (
                    <p className="text-xs text-[#A1A1AA] bg-[#0A0A0C] border border-[#262630] rounded-2xl p-3.5 sm:p-4 leading-relaxed">
                      Public submissions enter the Admin moderation queue (pending_approval)
                      before appearing on the public Timeline and Calendar.
                    </p>
                  )}
                </div>

                {/* Right / Bottom Column: Editable Event Details Form */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="border-b border-[#262630] pb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-mona text-lg font-bold tracking-[-0.02em] text-[#F4F4F6]">
                      {extractorUsed !== 'none'
                        ? 'Extracted Event Details (Verify Fields)'
                        : 'Event Details'}
                    </h3>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-medium text-[#A1A1AA]">
                        Poster optional
                      </span>
                      {!editingEvent && (title || organizer || venue || notes) && (
                        <button
                          type="button"
                          onClick={resetFormFields}
                          className="text-[11px] font-medium text-[#FBBF24] hover:underline"
                        >
                          Reset Fields
                        </button>
                      )}
                    </div>
                  </div>

                  {duplicateMatches.length > 0 && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="flex items-start gap-2 text-[#FBBF24]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Similar event already exists:{' '}
                          <strong className="text-[#F4F4F6]">
                            {duplicateMatches[0].title}
                          </strong>{' '}
                          on <span className="tabular-nums">{duplicateMatches[0].date}</span>
                        </span>
                      </div>
                      {onInspectExistingEvent && (
                        <button
                          type="button"
                          onClick={() => onInspectExistingEvent(duplicateMatches[0])}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0A0A0C] border border-[#F59E0B]/50 text-[#FBBF24] hover:text-white font-semibold whitespace-nowrap self-start sm:self-auto"
                        >
                          <span>Inspect Event</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Event Title *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={140}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. KU HackFest 2026"
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-medium text-[#A1A1AA]">
                          Organizing Club / Organizer *
                        </label>
                        {onOpenLogoManager && (
                          <button
                            type="button"
                            onClick={onOpenLogoManager}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FBBF24] hover:underline"
                          >
                            <Shapes className="w-3 h-3" />
                            <span>Configure Club Logos ({clubLogos.length})</span>
                          </button>
                        )}
                      </div>

                      {(matchedLogoIds.length > 0 || logoCandidates.length > 0) && (
                        <div className="p-2.5 rounded-xl bg-[#0A0A0C] border border-[#10B981]/35 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#34D399]">
                              Recognized Club Logo(s) from Registry
                            </span>
                            {matchedLogoIds.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const combined = matchedLogoIds
                                    .map((id) => clubLogos.find((l) => l.id === id)?.clubName)
                                    .filter(Boolean)
                                    .join(' · ');
                                  if (combined) setOrganizer(combined);
                                }}
                                className="text-[11px] font-medium text-[#FBBF24] hover:underline"
                              >
                                Combine Co-Hosts
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(logoCandidates.length > 0
                              ? logoCandidates
                              : matchedLogoIds.map((id) => ({
                                  logoId: id,
                                  clubName:
                                    clubLogos.find((l) => l.id === id)?.clubName || id,
                                  confidence: 'high' as const,
                                  score: 0.95,
                                  matchedVia: 'vision' as const,
                                }))
                            ).map((cand) => {
                              const logoObj = clubLogos.find((l) => l.id === cand.logoId);
                              const thumb = logoObj ? resolveClubLogoSrc(logoObj) : '';
                              const isSelected = organizer
                                .toLowerCase()
                                .includes(cand.clubName.toLowerCase());
                              return (
                                <button
                                  key={cand.logoId}
                                  type="button"
                                  onClick={() => setOrganizer(cand.clubName)}
                                  className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs transition-colors ${
                                    isSelected
                                      ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#F4F4F6]'
                                      : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:border-[#F59E0B]'
                                  }`}
                                >
                                  {thumb && (
                                    <img
                                      src={thumb}
                                      alt={cand.clubName}
                                      className="w-4 h-4 object-contain rounded"
                                    />
                                  )}
                                  <span className="font-medium">{cand.clubName}</span>
                                  <span className="text-[10px] text-[#71717A] uppercase">
                                    {cand.confidence}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <input
                        type="text"
                        required
                        maxLength={100}
                        list="evegallery-registered-clubs"
                        value={organizer}
                        onChange={(e) => setOrganizer(e.target.value)}
                        placeholder="e.g. Kathmandu University Computer Club (KUCC)"
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                      {clubLogos.length > 0 && (
                        <>
                          <datalist id="evegallery-registered-clubs">
                            {clubLogos.map((logo) => (
                              <option key={logo.id} value={logo.clubName} />
                            ))}
                          </datalist>
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                            {clubLogos.slice(0, 7).map((logo) => {
                              const thumb = resolveClubLogoSrc(logo);
                              const active = organizer
                                .toLowerCase()
                                .includes(logo.clubName.toLowerCase());
                              return (
                                <button
                                  key={logo.id}
                                  type="button"
                                  title={`Select ${logo.clubName} (Shift-click to add co-host)`}
                                  onClick={(e) => {
                                    if (e.shiftKey && organizer.trim() && !active) {
                                      setOrganizer(`${organizer.trim()} · ${logo.clubName}`);
                                    } else {
                                      setOrganizer(logo.clubName);
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                                    active
                                      ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FBBF24]'
                                      : 'bg-[#0A0A0C] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-[#3F3F4E]'
                                  }`}
                                >
                                  {thumb && (
                                    <img
                                      src={thumb}
                                      alt=""
                                      className="w-3.5 h-3.5 object-contain rounded"
                                    />
                                  )}
                                  <span>{logo.aliases[0] || logo.clubName}</span>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Event Type *
                      </label>
                      <select
                        value={eventType}
                        onChange={(e) => setEventType(e.target.value as EventType)}
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      >
                        {EVENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Mode *
                      </label>
                      <select
                        value={mode}
                        onChange={(e) => setMode(e.target.value as EventMode)}
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      >
                        <option value="In-Person">In-Person (Campus)</option>
                        <option value="Online">Online (Virtual)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Start Date (AD) *
                      </label>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        End Date (Optional AD)
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Time *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={timeString}
                        onChange={(e) => setTimeString(e.target.value)}
                        placeholder="09:00 AM – 05:00 PM"
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {[
                          { label: '9–5', value: '09:00 AM – 05:00 PM' },
                          { label: '10–4', value: '10:00 AM – 04:00 PM' },
                          { label: '6–8 PM', value: '06:00 PM – 08:00 PM' },
                          { label: 'Deadline', value: '11:59 PM (Submission Deadline)' },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setTimeString(preset.value)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                              timeString === preset.value
                                ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#FBBF24]'
                                : 'bg-[#0A0A0C] border-[#262630] text-[#71717A] hover:text-[#F4F4F6]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="block text-xs font-medium text-[#A1A1AA]">
                          Registration Deadline
                        </label>
                        {startDate && registrationDeadline !== startDate && (
                          <button
                            type="button"
                            onClick={() => setRegistrationDeadline(startDate)}
                            className="text-[11px] font-medium text-[#FBBF24] hover:underline"
                          >
                            Same as start
                          </button>
                        )}
                      </div>
                      <input
                        type="date"
                        value={registrationDeadline}
                        onChange={(e) => setRegistrationDeadline(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Venue / Virtual Platform
                      </label>
                      <input
                        type="text"
                        maxLength={140}
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        placeholder="CV Raman Auditorium / Zoom"
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    {/* 3-Way Registration Fee Segmented Control */}
                    <div className="sm:col-span-2 space-y-2">
                      <label className="block text-xs font-medium text-[#A1A1AA]">
                        Registration Fee *
                      </label>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <div
                          role="group"
                          aria-label="Registration fee type"
                          className="grid grid-cols-3 p-1 bg-[#0A0A0C] border border-[#262630] rounded-full min-h-[44px] flex-1"
                        >
                          {(
                            [
                              { id: 'free', label: 'Free', shortLabel: 'Free' },
                              {
                                id: 'unspecified',
                                label: '--- (Not Mentioned)',
                                shortLabel: '---',
                              },
                              { id: 'paid', label: 'Amount (NRs)', shortLabel: 'NRs' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setFeeType(opt.id)}
                              className={`min-h-[36px] px-2 sm:px-3 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                                feeType === opt.id
                                  ? opt.id === 'free'
                                    ? 'bg-[#10B981]/20 text-[#34D399]'
                                    : opt.id === 'paid'
                                      ? 'bg-[#F59E0B]/20 text-[#FBBF24]'
                                      : 'bg-[#262630] text-[#F4F4F6]'
                                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                              }`}
                            >
                              <span className="sm:hidden">{opt.shortLabel}</span>
                              <span className="hidden sm:inline">{opt.label}</span>
                            </button>
                          ))}
                        </div>

                        {feeType === 'paid' && (
                          <div className="relative w-full sm:w-40 shrink-0">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#F59E0B]">
                              NRs.
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              required
                              value={feeAmountNRs}
                              onChange={(e) => setFeeAmountNRs(e.target.value)}
                              placeholder="500"
                              aria-label="Fee amount in NRs"
                              className="w-full min-h-[44px] pl-12 pr-3.5 bg-[#0A0A0C] border border-[#F59E0B]/60 rounded-full text-sm text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Registration Link
                      </label>
                      <input
                        type="url"
                        maxLength={500}
                        value={registrationLink}
                        onChange={(e) => setRegistrationLink(e.target.value)}
                        placeholder="https://..."
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Guidelines Link
                      </label>
                      <input
                        type="url"
                        maxLength={500}
                        value={guidelinesLink}
                        onChange={(e) => setGuidelinesLink(e.target.value)}
                        placeholder="https://..."
                        className="w-full min-h-[44px] px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Notes / Original BS Dates / Raw OCR Text
                      </label>
                      <textarea
                        rows={4}
                        maxLength={2500}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Original Nepali BS date strings, event highlights, or fallback OCR text..."
                        className="w-full p-3.5 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-xs text-[#F4F4F6] leading-relaxed focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Drawer Footer */}
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-[#262630] bg-[#0E0E12] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {editingEvent?.status === 'pending_approval' ? (
                    <span className="text-[#34D399]">
                      Approving pending visitor submission
                    </span>
                  ) : (
                    <div
                      role="group"
                      aria-label="Admin publish status"
                      className="inline-flex items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full"
                    >
                      <button
                        type="button"
                        onClick={() => setAdminPublishTarget('approved')}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                          adminPublishTarget === 'approved'
                            ? 'bg-[#10B981]/20 text-[#34D399]'
                            : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                        }`}
                      >
                        Publish Now
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminPublishTarget('pending_approval')}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                          adminPublishTarget === 'pending_approval'
                            ? 'bg-[#F59E0B]/20 text-[#FBBF24]'
                            : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                        }`}
                      >
                        Save to Pending Queue
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <span className="hidden sm:inline text-xs text-[#71717A]">
                  Submitting to Moderation Queue (pending_approval)
                </span>
              )}
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-white bg-[#1B1B22] rounded-full transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || isScanning || attachingManualPoster}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {editingEvent
                      ? editingEvent.status === 'pending_approval' && isAdmin
                        ? 'Approve & Publish'
                        : 'Save Changes'
                      : isAdmin
                        ? adminPublishTarget === 'pending_approval'
                          ? 'Save to Queue'
                          : 'Publish Event'
                        : 'Submit for Approval'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
