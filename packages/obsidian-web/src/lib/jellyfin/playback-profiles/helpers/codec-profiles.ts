import {
  CodecType,
  ProfileConditionType,
  ProfileConditionValue,
  type CodecProfile,
  type ProfileCondition
} from '@jellyfin/sdk/lib/generated-client';
import {
  isApple,
  isChromiumBased,
  isEdge,
  isMobile,
  isPs4,
  isTizen,
  isTv,
  isWebOS,
  isXbox,
  safariVersion
} from '../../browser-detection';

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function canPlayOrMse(videoTestElement: HTMLVideoElement, mimeType: string): boolean {
  if (videoTestElement.canPlayType?.(mimeType).replace(/no/, '')) {
    return true;
  }

  return (
    typeof MediaSource !== 'undefined'
    && typeof MediaSource.isTypeSupported === 'function'
    && MediaSource.isTypeSupported(mimeType)
  );
}

function getGlobalMaxVideoBitrate(): number | undefined {
  let isTizenFhd = false;
  const globalRecord = globalThis as Record<string, unknown>;

  if (isTizen() && isObjectRecord(globalRecord.webapis)) {
    const productInfo = globalRecord.webapis.productinfo;

    if (
      isObjectRecord(productInfo)
      && typeof productInfo.isUdPanelSupported === 'function'
    ) {
      isTizenFhd = !(productInfo.isUdPanelSupported as () => boolean)();
    }
  }

  if (isPs4()) {
    return 8_000_000;
  }

  if (isXbox()) {
    return 12_000_000;
  }

  if (isTizen() && isTizenFhd) {
    return 20_000_000;
  }

  return undefined;
}

function createProfileCondition(
  Property: ProfileConditionValue,
  Condition: ProfileConditionType,
  Value: string,
  IsRequired = false
): ProfileCondition {
  return {
    Condition,
    Property,
    Value,
    IsRequired
  };
}

export function getAacCodecProfileConditions(
  videoTestElement: HTMLVideoElement
): ProfileCondition[] {
  const supportsSecondaryAudio = isTizen();
  const conditions: ProfileCondition[] = [];

  if (
    !videoTestElement
      .canPlayType('video/mp4; codecs="avc1.640029, mp4a.40.5"')
      .replace(/no/, '')
  ) {
    conditions.push(
      createProfileCondition(
        ProfileConditionValue.AudioProfile,
        ProfileConditionType.NotEquals,
        'HE-AAC'
      )
    );
  }

  if (!supportsSecondaryAudio) {
    conditions.push(
      createProfileCondition(
        ProfileConditionValue.IsSecondaryAudio,
        ProfileConditionType.Equals,
        'false'
      )
    );
  }

  return conditions;
}

export function getCodecProfiles(
  videoTestElement: HTMLVideoElement
): CodecProfile[] {
  const codecProfiles: CodecProfile[] = [];
  const aacProfileConditions = getAacCodecProfileConditions(videoTestElement);
  const supportsSecondaryAudio = isTizen();

  if (aacProfileConditions.length) {
    codecProfiles.push({
      Type: CodecType.VideoAudio,
      Codec: 'aac',
      Conditions: aacProfileConditions
    });
  }

  if (!supportsSecondaryAudio) {
    codecProfiles.push({
      Type: CodecType.VideoAudio,
      Conditions: [
        createProfileCondition(
          ProfileConditionValue.IsSecondaryAudio,
          ProfileConditionType.Equals,
          'false'
        )
      ]
    });
  }

  let maxH264Level = 42;
  let h264Profiles = 'high|main|baseline|constrained baseline';

  if (
    isTv()
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="avc1.640833"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="avc1.640033"')
  ) {
    maxH264Level = 51;
  }

  if (
    canPlayOrMse(videoTestElement, 'video/mp4; codecs="avc1.640834"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="avc1.640034"')
  ) {
    maxH264Level = 52;
  }

  if (
    (isTizen()
      || canPlayOrMse(videoTestElement, 'video/mp4; codecs="avc1.6e0033"'))
    && (!isApple() || !isWebOS() || !isEdge() || isChromiumBased())
  ) {
    h264Profiles += '|high 10';
  }

  let maxHevcLevel = 120;
  let hevcProfiles = 'main';
  const hevcProfilesMain10 = 'main|main 10';

  if (
    canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.1.4.L123"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hev1.1.4.L123"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.1.6.L123.90"')
  ) {
    maxHevcLevel = 123;
  }

  if (
    canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L123"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hev1.2.4.L123"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L123.B0"')
  ) {
    maxHevcLevel = 123;
    hevcProfiles = hevcProfilesMain10;
  }

  if (canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.1.6.L150.90"')) {
    maxHevcLevel = 150;
  }

  if (canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L150.B0"')) {
    maxHevcLevel = 150;
    hevcProfiles = hevcProfilesMain10;
  }

  if (
    canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L153"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hev1.2.4.L153"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L153.B0"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hev1.2.4.L153.B0"')
  ) {
    maxHevcLevel = 153;
    hevcProfiles = hevcProfilesMain10;
  }

  if (
    canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L183"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hev1.2.4.L183"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hvc1.2.4.L183.B0"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="hev1.2.4.L183.B0"')
  ) {
    maxHevcLevel = 183;
    hevcProfiles = hevcProfilesMain10;
  }

  const hevcCodecProfileConditions: ProfileCondition[] = [
    createProfileCondition(
      ProfileConditionValue.IsAnamorphic,
      ProfileConditionType.NotEquals,
      'true'
    ),
    createProfileCondition(
      ProfileConditionValue.VideoProfile,
      ProfileConditionType.EqualsAny,
      hevcProfiles
    ),
    createProfileCondition(
      ProfileConditionValue.VideoLevel,
      ProfileConditionType.LessThanEqual,
      maxHevcLevel.toString()
    )
  ];

  const h264CodecProfileConditions: ProfileCondition[] = [
    createProfileCondition(
      ProfileConditionValue.IsAnamorphic,
      ProfileConditionType.NotEquals,
      'true'
    ),
    createProfileCondition(
      ProfileConditionValue.VideoProfile,
      ProfileConditionType.EqualsAny,
      h264Profiles
    ),
    createProfileCondition(
      ProfileConditionValue.VideoLevel,
      ProfileConditionType.LessThanEqual,
      maxH264Level.toString()
    )
  ];

  if (!isTv()) {
    h264CodecProfileConditions.push(
      createProfileCondition(
        ProfileConditionValue.IsInterlaced,
        ProfileConditionType.NotEquals,
        'true'
      )
    );
    hevcCodecProfileConditions.push(
      createProfileCondition(
        ProfileConditionValue.IsInterlaced,
        ProfileConditionType.NotEquals,
        'true'
      )
    );
  }

  const globalMaxVideoBitrate = (getGlobalMaxVideoBitrate() ?? '').toString();

  if (globalMaxVideoBitrate) {
    h264CodecProfileConditions.push(
      createProfileCondition(
        ProfileConditionValue.VideoBitrate,
        ProfileConditionType.LessThanEqual,
        globalMaxVideoBitrate,
        true
      )
    );
    hevcCodecProfileConditions.push(
      createProfileCondition(
        ProfileConditionValue.VideoBitrate,
        ProfileConditionType.LessThanEqual,
        globalMaxVideoBitrate,
        true
      )
    );
  }

  if (isApple() && isMobile() && Number(safariVersion()) < 13) {
    const codecProfile: CodecProfile = {
      Type: CodecType.Video,
      Codec: 'h264',
      Container: 'ts',
      Conditions: h264CodecProfileConditions.filter(
        (condition) => condition.Property !== 'VideoLevel'
      )
    };

    codecProfile.Conditions?.push(
      createProfileCondition(
        ProfileConditionValue.VideoLevel,
        ProfileConditionType.LessThanEqual,
        '42'
      )
    );

    codecProfiles.push(codecProfile);
  }

  codecProfiles.push(
    {
      Type: CodecType.Video,
      Codec: 'h264',
      Conditions: h264CodecProfileConditions
    },
    {
      Type: CodecType.Video,
      Codec: 'hevc',
      Conditions: hevcCodecProfileConditions
    }
  );

  return codecProfiles;
}
