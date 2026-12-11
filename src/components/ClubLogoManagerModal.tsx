import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  ImagePlus,
  Loader2,
  RotateCcw,
  Shapes,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ClubLogoRecord } from '../types/evegallery';
import { compressImageMax1200 } from '../utils/imageCompress';
import {
  MAX_SVG_MARKUP_CHARS,
  resolveClubLogoSrc,
  sanitizeSvgMarkup,
  svgMarkupToDataUrl,
} from '../utils/svgLogoUtils';

interface ClubLogoManagerModalProps {
  isOpen: boolean;
  clubLogos: ClubLogoRecord[];
  isSignedIn: boolean;
  isAdmin: boolean;
  currentUid?: string | null;
  onClose: () => void;
  onSaveLogo: (
    data: Omit<ClubLogoRecord, 'id' | 'createdBy'>,
    editingId?: string
  ) => Promise<void>;
  onDeleteLogo: (logoId: string) => Promise<void>;
  onResetDefaults: () => Promise<void>;
}

export const ClubLogoManagerModal: React.FC<ClubLogoManagerModalProps> = ({
  isOpen,
  clubLogos,
  isSignedIn,
  isAdmin,
  currentUid,
  onClose,
  onSaveLogo,
  onDeleteLogo,
  onResetDefaults,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [clubName, setClubName] = useState('');
  const [aliasesInput, setAliasesInput] = useState('');
  const [visualDescription, setVisualDescription] = useState('');
  const [svgMarkup, setSvgMarkup] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [isPreconfigured, setIsPreconfigured] = useState(false);

  const [artworkMode, setArtworkMode] = useState<'svg' | 'url'>('svg');
  const [saving, setSaving] = useState(false);
  const [busyFile, setBusyFile] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearForm = () => {
    setEditingId(null);
    setClubName('');
    setAliasesInput('');
    setVisualDescription('');
    setSvgMarkup('');
    setLogoUrl('');
    setIsPreconfigured(false);
    setArtworkMode('svg');
    setErrorMessage(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    clearForm();
    setStatusMessage(null);
    setConfirmDeleteId(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canModifyRecord = (item: ClubLogoRecord): boolean => {
    if (!isSignedIn) return false;
    if (isAdmin) return true;
    return Boolean(currentUid && item.createdBy === currentUid);
  };

  const handleLoadForEdit = (item: ClubLogoRecord) => {
    setEditingId(item.id);
    setClubName(item.clubName);
    setAliasesInput(item.aliases.join(', '));
    setVisualDescription(item.visualDescription || '');
    setSvgMarkup(item.svgMarkup || '');
    setLogoUrl(item.logoUrl || '');
    setIsPreconfigured(Boolean(item.isPreconfigured));
    setArtworkMode(item.svgMarkup ? 'svg' : 'url');
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyFile(true);

    try {
      const lowerName = file.name.toLowerCase();
      if (file.type === 'image/svg+xml' || lowerName.endsWith('.svg')) {
        const rawText = await file.text();
        try {
          const cleanSvg = sanitizeSvgMarkup(rawText);
          setSvgMarkup(cleanSvg);
          setLogoUrl('');
          setArtworkMode('svg');
          setStatusMessage(`Loaded sanitized SVG (${cleanSvg.length} chars).`);
        } catch (svgErr) {
          // If SVG file exceeds 12KB limit, rasterize to a compact PNG asset cleanly
          const svgDataUrl = svgMarkupToDataUrl(
            rawText.match(/<svg[\s\S]*<\/svg>/i)?.[0] || ''
          );
          if (!svgDataUrl) throw svgErr;
          const compressed = await compressImageMax1200(svgDataUrl, 256, 0.92);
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
                setLogoUrl(upJson.url);
                setSvgMarkup('');
                setArtworkMode('url');
                setStatusMessage('Large SVG converted to compact emblem image.');
                return;
              }
            }
          } catch {
            // Offline fallback below
          }
          setLogoUrl(compressed.dataUrl);
          setSvgMarkup('');
          setArtworkMode('url');
        }
        return;
      }

      if (!file.type.startsWith('image/')) {
        throw new Error('Select an .svg, .png, .jpg, or .webp club logo file.');
      }

      const compressed = await compressImageMax1200(file, 256, 0.9);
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
            setLogoUrl(upJson.url);
            setSvgMarkup('');
            setArtworkMode('url');
            setStatusMessage('Logo image uploaded and compressed.');
            return;
          }
        }
      } catch {
        // Fallback below if local upload endpoint unreachable
      }
      setLogoUrl(compressed.dataUrl);
      setSvgMarkup('');
      setArtworkMode('url');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load logo artwork file.'
      );
    } finally {
      setBusyFile(false);
    }
  };

  const livePreviewSrc = (() => {
    if (artworkMode === 'svg' && svgMarkup.trim()) {
      try {
        return svgMarkupToDataUrl(sanitizeSvgMarkup(svgMarkup));
      } catch {
        return '';
      }
    }
    if (logoUrl.trim()) return logoUrl.trim();
    if (svgMarkup.trim()) {
      try {
        return svgMarkupToDataUrl(sanitizeSvgMarkup(svgMarkup));
      } catch {
        return '';
      }
    }
    return '';
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!isSignedIn) {
      setErrorMessage('Sign in from Profile (or switch Sandbox role) to save club logos.');
      return;
    }

    const cleanName = clubName.trim();
    if (cleanName.length < 2) {
      setErrorMessage('Club Name must be at least 2 characters.');
      return;
    }

    let cleanSvg = '';
    if (svgMarkup.trim() && (artworkMode === 'svg' || !logoUrl.trim())) {
      try {
        cleanSvg = sanitizeSvgMarkup(svgMarkup);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Invalid SVG markup.');
        return;
      }
    }

    const cleanUrl = !cleanSvg ? logoUrl.trim() : '';
    if (!cleanSvg && !cleanUrl) {
      setErrorMessage('Upload an SVG/image file, paste SVG markup, or provide a logo URL.');
      return;
    }

    const aliases = aliasesInput
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean)
      .slice(0, 15);

    setSaving(true);
    try {
      await onSaveLogo(
        {
          clubName: cleanName,
          aliases,
          svgMarkup: cleanSvg || undefined,
          logoUrl: cleanUrl || undefined,
          visualDescription:
            visualDescription.trim() ||
            `Custom emblem registered for ${cleanName} for poster organizer differentiation.`,
          isPreconfigured: editingId ? isPreconfigured : false,
        },
        editingId || undefined
      );
      setStatusMessage(
        editingId
          ? `Updated "${cleanName}" logo configuration.`
          : `Added "${cleanName}" logo to poster recognition registry.`
      );
      clearForm();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save club logo.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onResetDefaults();
      clearForm();
      setStatusMessage('Restored pre-configured SVG asset mappings.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to restore defaults.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manage Club Logos for Poster Recognition"
    >
      <div
        className="w-full max-w-5xl h-[94dvh] md:h-auto md:max-h-[90vh] bg-[#131318] border-t md:border border-[#262630] rounded-t-3xl md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden flex justify-center pt-2.5 pb-1 bg-[#0E0E12] shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-[#3F3F4E]" />
        </div>

        <div className="px-4 sm:px-6 py-4 border-b border-[#262630] bg-[#0E0E12] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shapes className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-mona text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#F4F4F6] truncate">
                Club Logo Recognition Directory
              </h2>
              <p className="text-[11px] sm:text-xs text-[#A1A1AA] truncate">
                Map SVG emblems and aliases to official club names for AI & offline poster scanning.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close club logo manager"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#A1A1AA] hover:text-white hover:bg-[#262630]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Configured Club Logos List */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Configured Logos ({clubLogos.length})
              </h3>
              {isSignedIn && (
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleReset()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] text-[11px] font-medium text-[#A1A1AA] hover:text-[#FBBF24] disabled:opacity-50"
                >
                  <RotateCcw className={`w-3 h-3 ${resetting ? 'animate-spin' : ''}`} />
                  <span>Restore Pre-Configured</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5 max-h-[54vh] overflow-y-auto pr-1">
              {clubLogos.map((item) => {
                const thumbSrc = resolveClubLogoSrc(item);
                const editable = canModifyRecord(item);
                const isEditingThis = editingId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-2xl border transition-colors flex items-start justify-between gap-3 ${
                      isEditingThis
                        ? 'bg-[#191620] border-[#F59E0B]/70'
                        : 'bg-[#0A0A0C] border-[#262630]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-[#131318] border border-[#262630] flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={`${item.clubName} logo`}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <Shapes className="w-5 h-5 text-[#71717A]" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display text-sm font-bold text-[#F4F4F6] truncate">
                            {item.clubName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                              item.isPreconfigured
                                ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#FBBF24]'
                                : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#34D399]'
                            }`}
                          >
                            {item.isPreconfigured ? 'Pre-configured SVG' : 'Custom'}
                          </span>
                        </div>

                        {item.aliases.length > 0 && (
                          <p className="text-[11px] text-[#A1A1AA] truncate">
                            Aliases: {item.aliases.join(', ')}
                          </p>
                        )}
                        {item.visualDescription && (
                          <p className="text-[11px] text-[#71717A] line-clamp-2">
                            {item.visualDescription}
                          </p>
                        )}
                      </div>
                    </div>

                    {editable && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLoadForEdit(item)}
                          aria-label={`Edit ${item.clubName} logo`}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full bg-[#131318] border border-[#262630] hover:border-[#F59E0B] text-[#A1A1AA] hover:text-[#FBBF24]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === item.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteLogo(item.id);
                              setConfirmDeleteId(null);
                              if (editingId === item.id) clearForm();
                            }}
                            className="px-2.5 py-1 rounded-full bg-[#F43F5E] text-white text-[10px] font-semibold"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Remove ${item.clubName} logo`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full bg-[#131318] border border-[#262630] hover:border-[#F43F5E] text-[#A1A1AA] hover:text-[#FDA4AF]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Add / Edit Club Logo Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 bg-[#0A0A0C] border border-[#262630] rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#262630] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F43F5E]" />
                <h3 className="font-mona text-base font-bold text-[#F4F4F6]">
                  {editingId ? 'Edit Club Logo Mapping' : 'Add Club Logo & Name'}
                </h3>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={clearForm}
                  className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6]"
                >
                  + New Logo
                </button>
              )}
            </div>

            {!isSignedIn && (
              <div className="p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 text-xs text-[#FBBF24]">
                Browsing in Visitor mode. Sign in under Profile (or use the Local Sandbox badge) to
                add or edit club logo mappings.
              </div>
            )}

            {statusMessage && (
              <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/35 flex items-center gap-2 text-xs text-[#34D399]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div className="p-3 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/35 text-xs text-[#FDA4AF]">
                {errorMessage}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Official Club Name *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder="e.g. Robotics & Mechatronics Club"
                className="w-full min-h-[42px] px-3.5 bg-[#131318] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Poster Aliases / Social Handles (comma-separated)
              </label>
              <input
                type="text"
                maxLength={250}
                value={aliasesInput}
                onChange={(e) => setAliasesInput(e.target.value)}
                placeholder="e.g. RMC, Robotics Club, @rmc_ku"
                className="w-full min-h-[42px] px-3.5 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Visual Distinguishing Cues (helps AI differentiate similar crests)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={visualDescription}
                onChange={(e) => setVisualDescription(e.target.value)}
                placeholder="e.g. Dual amber interlocking gear circles inside a dark square corner badge"
                className="w-full p-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#A1A1AA]">
                  Logo SVG or Artwork *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busyFile}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#131318] border border-[#262630] hover:border-[#F59E0B] text-xs font-semibold text-[#F4F4F6]"
                  >
                    {busyFile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#F59E0B]" />
                    )}
                    <span>Upload .SVG / Image</span>
                  </button>
                </div>
              </div>

              <div
                role="group"
                aria-label="Logo input format"
                className="inline-flex items-center p-0.5 bg-[#131318] border border-[#262630] rounded-full"
              >
                <button
                  type="button"
                  onClick={() => setArtworkMode('svg')}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium ${
                    artworkMode === 'svg'
                      ? 'bg-[#262630] text-[#F4F4F6]'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  Paste SVG Code
                </button>
                <button
                  type="button"
                  onClick={() => setArtworkMode('url')}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium ${
                    artworkMode === 'url'
                      ? 'bg-[#262630] text-[#F4F4F6]'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  Asset / Image URL
                </button>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-16 h-16 rounded-2xl bg-[#131318] border border-[#262630] flex items-center justify-center p-2 shrink-0 overflow-hidden">
                  {livePreviewSrc ? (
                    <img
                      src={livePreviewSrc}
                      alt="Live club logo preview"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-[#71717A]" />
                  )}
                </div>

                {artworkMode === 'svg' ? (
                  <textarea
                    rows={4}
                    maxLength={MAX_SVG_MARKUP_CHARS}
                    value={svgMarkup}
                    onChange={(e) => setSvgMarkup(e.target.value)}
                    placeholder='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">...</svg>'
                    className="flex-1 p-2.5 bg-[#131318] border border-[#262630] rounded-xl text-[11px] font-mono text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                  />
                ) : (
                  <input
                    type="text"
                    maxLength={500}
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="/assets/club-logos/custom.svg or https://..."
                    className="flex-1 min-h-[42px] px-3 bg-[#131318] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              {editingId && (
                <button
                  type="button"
                  onClick={clearForm}
                  className="px-4 py-2 rounded-full bg-[#1B1B22] text-xs font-semibold text-[#A1A1AA] hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                disabled={saving || busyFile || !isSignedIn}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingId ? 'Save Logo Changes' : 'Register Club Logo'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
