import {
  SubtitleDeliveryMethod,
  type SubtitleProfile
} from '@jellyfin/sdk/lib/generated-client';

export function getSubtitleProfiles(): SubtitleProfile[] {
  return [
    {
      Format: 'vtt',
      Method: SubtitleDeliveryMethod.External
    },
    {
      Format: 'ass',
      Method: SubtitleDeliveryMethod.External
    },
    {
      Format: 'ssa',
      Method: SubtitleDeliveryMethod.External
    },
    {
      Format: 'pgssub',
      Method: SubtitleDeliveryMethod.External
    }
  ];
}
