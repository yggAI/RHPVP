'use client';

import { useEffect } from 'react';
import { bindStageScale } from '@/lib/stage';

/** 静态页面的 1600x900 UI 舞台等比缩放（/play 由引擎自己绑定，勿在此页使用） */
export default function StageScaler() {
  useEffect(() => bindStageScale(), []);
  return null;
}
