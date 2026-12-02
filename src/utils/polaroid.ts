/**
 * 将当前 WebGL 画面合成为一张带日期、成长百分比与输入次数的极简拍立得卡片 PNG
 */
export async function composePolaroidCard(
  snapshotDataUrl: string,
  options: {
    growthProgress: number;
    totalInputs: number;
    companionDays?: number;
    isPeaking: boolean;
  },
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load snapshot'));
    el.src = snapshotDataUrl;
  });

  const cardW = 960;
  const cardH = 1160;
  const pad = 52;
  const photoW = cardW - pad * 2;
  const photoH = 820;

  const canvas = document.createElement('canvas');
  canvas.width = cardW;
  canvas.height = cardH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return snapshotDataUrl;

  // 温润米白相纸底色
  ctx.fillStyle = '#f8f4ec';
  ctx.fillRect(0, 0, cardW, cardH);

  // 极淡相纸内框阴影
  ctx.fillStyle = '#e7dfd1';
  ctx.fillRect(pad - 2, pad - 2, photoW + 4, photoH + 4);

  // 按 cover 居中裁剪绘制生态缸画面
  const srcRatio = img.width / Math.max(1, img.height);
  const dstRatio = photoW / photoH;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (srcRatio > dstRatio) {
    sw = img.height * dstRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / dstRatio;
    sy = (img.height - sh) / 2;
  }

  // 若是透明背景模式，给相纸内衬一层柔和暖深底色防止发灰
  ctx.fillStyle = '#201914';
  ctx.fillRect(pad, pad, photoW, photoH);
  ctx.drawImage(img, sx, sy, sw, sh, pad, pad, photoW, photoH);

  // 底部留白手账文字
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}  ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const pct = Math.round(options.growthProgress * 100);
  const subtitle = options.isPeaking
    ? '「 美好总是霎那 · 巅峰绽放 」'
    : `「 古法桌面生态缸 · 生长 ${pct}% 」`;

  ctx.fillStyle = '#2e261f';
  ctx.font = '500 30px "PingFang SC", "Microsoft YaHei", serif';
  ctx.fillText(subtitle, pad, pad + photoH + 88);

  ctx.fillStyle = '#7c6e60';
  ctx.font = '400 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  const daysText = options.companionDays ? `   ·   陪伴第 ${options.companionDays} 天` : '';
  ctx.fillText(
    `${dateStr}${daysText}   ·   输入 ${options.totalInputs} 次`,
    pad,
    pad + photoH + 144,
  );

  // 右下角极简印章感小落款
  ctx.fillStyle = '#a38d74';
  ctx.textAlign = 'right';
  ctx.font = '400 20px Georgia, serif';
  ctx.fillText('MICRO LANDSCAPE', cardW - pad, pad + photoH + 144);

  return canvas.toDataURL('image/png');
}

export function triggerImageDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
