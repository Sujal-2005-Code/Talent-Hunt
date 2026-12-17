import { MediaCategory, MediaResourceType } from '@prisma/client';

export interface MediaDeliveryVariants {
  originalUrl: string;
  optimizedUrl: string;
  thumbnailUrl: string;
  responsiveWidths: Array<{ width: number; url: string }>;
}

/**
 * Generates Cloudinary delivery variants preserving natural vibrant colours.
 * Never appends grayscale (`e_grayscale`) or colour-grading filters.
 */
export function buildMediaDeliveryVariants(params: {
  secureUrl: string;
  providerAssetId: string;
  resourceType: MediaResourceType;
  category: MediaCategory;
}): MediaDeliveryVariants {
  const { secureUrl, providerAssetId, resourceType, category } = params;

  const match = /^https:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video)\/upload\//i.exec(
    secureUrl,
  );
  if (!match) {
    return {
      originalUrl: secureUrl,
      optimizedUrl: secureUrl,
      thumbnailUrl: secureUrl,
      responsiveWidths: [],
    };
  }

  const cloudName = match[1];
  const cldType = resourceType === MediaResourceType.VIDEO ? 'video' : 'image';
  const basePrefix = `https://res.cloudinary.com/${cloudName}/${cldType}/upload`;

  if (resourceType === MediaResourceType.VIDEO) {
    const thumbnailUrl = `https://res.cloudinary.com/${cloudName}/video/upload/so_0,f_jpg,q_auto,c_limit,w_640/${providerAssetId}.jpg`;
    const optimizedUrl = `${basePrefix}/f_auto,q_auto/${providerAssetId}`;
    return {
      originalUrl: secureUrl,
      optimizedUrl,
      thumbnailUrl,
      responsiveWidths: [],
    };
  }

  const optimizedTransform =
    category === MediaCategory.PROFILE_AVATAR
      ? 'f_auto,q_auto,c_limit,w_512,h_512'
      : category === MediaCategory.PROFILE_COVER
        ? 'f_auto,q_auto,c_limit,w_1920'
        : 'f_auto,q_auto,c_limit,w_1600';

  const thumbTransform =
    category === MediaCategory.PROFILE_AVATAR
      ? 'f_auto,q_auto,c_limit,w_256,h_256'
      : 'f_auto,q_auto,c_limit,w_480';

  const widths = category === MediaCategory.PROFILE_AVATAR ? [128, 256, 512] : [480, 960, 1440];

  return {
    originalUrl: secureUrl,
    optimizedUrl: `${basePrefix}/${optimizedTransform}/${providerAssetId}`,
    thumbnailUrl: `${basePrefix}/${thumbTransform}/${providerAssetId}`,
    responsiveWidths: widths.map((width) => ({
      width,
      url: `${basePrefix}/f_auto,q_auto,c_limit,w_${width}/${providerAssetId}`,
    })),
  };
}
