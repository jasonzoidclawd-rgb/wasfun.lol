/**
 * Third-party videos a guide can show (`{{video:<key>}}`). Only videos whose
 * embed was checked (yt-dlp `playable_in_embed`, 2026-11-03) go here. The
 * creator and title are the uploader's own words, shown as the credit; the
 * guide's text never claims more than the clip's start and end show.
 */
export type GuideVideo = {
  platform: "youtube";
  id: string;
  /** seconds into the video where the relevant part starts and ends */
  start: number;
  end: number;
  creator: string;
  title: string;
};

export const GUIDE_VIDEOS: Record<string, GuideVideo> = {
  "rumble-bees-tw": {
    platform: "youtube",
    id: "fpzQLVICfso",
    start: 0,
    end: 176,
    creator: "不專業褪色者-阿青",
    title: "【ARAM海克斯大亂鬥】藍寶「蜜蜂來襲+升級雷霆風暴」一個大招結束團戰",
  },
  "rumble-bees-cn": {
    platform: "youtube",
    id: "3v7mq5UpWX0",
    start: 128,
    end: 159,
    creator: "防御塔质检员",
    title: "海斗4.0小蜜蜂，当前版本最超模海克斯，盘点适配五大冷门英雄",
  },
};
