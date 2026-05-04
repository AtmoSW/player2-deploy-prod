const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'm4v',
  'mov',
  'mkv',
  'avi',
  'wmv',
  'flv',
  'ogv',
  'mpg',
  'mpeg',
  'mpe',
  '3gp',
  '3g2',
  'ts',
  'm2ts',
  'mts',
  'mxf',
]);

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif']);
const AUDIO_EXTENSIONS = new Set(['mp3']);
const TEMPLATE_EXTENSIONS = new Set(['zip']);

const normalizeExtension = (ext) => (typeof ext === 'string' ? ext.trim().toLowerCase().replace(/^\./, '') : null);

const getExtensionFromPath = (value) => {
  if (typeof value !== 'string') return null;
  const clean = value.split('?')[0].split('#')[0];
  const lastDot = clean.lastIndexOf('.');
  if (lastDot === -1 || lastDot === clean.length - 1) return null;
  return normalizeExtension(clean.slice(lastDot + 1));
};

const isSupportedVideoExtension = (ext) => VIDEO_EXTENSIONS.has(normalizeExtension(ext));
const isSupportedImageExtension = (ext) => IMAGE_EXTENSIONS.has(normalizeExtension(ext));
const isSupportedAudioExtension = (ext) => AUDIO_EXTENSIONS.has(normalizeExtension(ext));
const isSupportedTemplateExtension = (ext) => TEMPLATE_EXTENSIONS.has(normalizeExtension(ext));

const isSupportedMediaPath = (value) => {
  const ext = getExtensionFromPath(value);
  return (
    isSupportedImageExtension(ext)
    || isSupportedVideoExtension(ext)
    || isSupportedAudioExtension(ext)
    || isSupportedTemplateExtension(ext)
  );
};

module.exports = {
  VIDEO_EXTENSIONS,
  IMAGE_EXTENSIONS,
  AUDIO_EXTENSIONS,
  TEMPLATE_EXTENSIONS,
  getExtensionFromPath,
  isSupportedVideoExtension,
  isSupportedImageExtension,
  isSupportedAudioExtension,
  isSupportedTemplateExtension,
  isSupportedMediaPath,
};
