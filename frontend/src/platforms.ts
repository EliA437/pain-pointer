export type SocialPlatform = 'reddit' | 'facebook' | 'instagram' | 'tiktok'

export interface PlatformInfo {
  businessUse: string
  communityModel: string
  keyFeatures: string[]
}

export interface Platform {
  id: SocialPlatform
  name: string
  color: string
  bgGradient?: string
  info: PlatformInfo
}

export const PLATFORMS: Platform[] = [
  {
    id: 'reddit',
    name: 'Reddit',
    color: '#FF4500',
    info: {
      businessUse:
        'Reddit is used by businesses primarily for community listening, brand awareness, and authentic engagement. Brands monitor relevant subreddits to understand real customer sentiment, answer product questions, and participate in niche conversations. AMAs (Ask Me Anything) are a popular format for founders and teams to build trust and transparency with potential customers.',
      communityModel:
        'Communities on Reddit are called subreddits (e.g. r/Fitness, r/startups). Businesses can create a branded subreddit as a support hub or community space, but overt promotion is often rejected by users. The most effective brands earn trust by contributing genuine value — sharing expertise, answering questions, and being transparent — before any selling happens.',
      keyFeatures: [
        'Subreddits as niche community hubs',
        'Upvote/downvote system surfaces the best content',
        'AMAs build direct founder-to-customer dialogue',
        'Reddit Ads target by subreddit interest',
        'Strong signal for product research and pain points',
      ],
    },
  },
  {
    id: 'facebook',
    name: 'Facebook',
    color: '#1877F2',
    info: {
      businessUse:
        'Facebook remains one of the most powerful platforms for local businesses, e-commerce, and community-driven brands. Businesses use Facebook Pages to post updates, run targeted ad campaigns, and manage customer reviews. Facebook Shops allow direct product listings and purchases without leaving the app, making it a full sales channel for many brands.',
      communityModel:
        'Facebook Groups are the engine of community on the platform. Brands create private or public groups around a topic, product, or lifestyle — not the brand itself. Members share experiences, ask questions, and help each other, which builds loyalty organically. The business acts as a facilitator rather than a broadcaster, keeping engagement high and reducing dependence on paid reach.',
      keyFeatures: [
        'Facebook Groups for owned community spaces',
        'Pages for official brand presence and reviews',
        'Facebook Ads with deep demographic targeting',
        'Facebook Shops for in-app e-commerce',
        'Events to drive local or virtual attendance',
      ],
    },
  },
  {
    id: 'instagram',
    name: 'Instagram',
    color: '#E1306C',
    bgGradient:
      'linear-gradient(135deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)',
    info: {
      businessUse:
        'Instagram is a visual-first platform ideal for brands with strong aesthetic appeal — fashion, food, fitness, health, and lifestyle. Businesses use it to build brand identity through consistent imagery, short-form Reels, and Stories. Instagram Shopping lets brands tag products directly in posts and Reels, turning content into a storefront. Influencer partnerships are especially effective here due to the platform\'s creator culture.',
      communityModel:
        'Community on Instagram forms around hashtags, shared aesthetics, and creator accounts rather than groups. Brands build community by encouraging user-generated content (UGC), resharing customer posts, and engaging through comments and DMs. A strong brand account becomes a destination people follow for inspiration, not just product updates. Collaborations with micro-influencers in a niche drive the most authentic community growth.',
      keyFeatures: [
        'Reels for short-form video discovery',
        'Stories for daily behind-the-scenes content',
        'Instagram Shopping for in-app product tagging',
        'UGC and hashtag campaigns build social proof',
        'Influencer and creator collaborations',
      ],
    },
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    color: '#010101',
    info: {
      businessUse:
        'TikTok has become a major discovery engine, especially for brands targeting Gen Z and Millennials. Businesses use it to show the human side of their brand through raw, entertaining short-form videos. Products frequently go viral through organic trends — the "TikTok made me buy it" effect is a real commercial force. TikTok Shop now allows direct in-app purchasing, and the algorithm heavily favors content quality over follower count, giving new brands a real shot at organic reach.',
      communityModel:
        'TikTok communities form around sounds, trends, hashtags, and creators rather than formal groups. Brands participate by joining trending formats (duets, stitches, challenges) and creating content that feels native to the platform — not polished ads. The comment section is a community in itself; brands that reply to comments with videos build enormous goodwill. Partnering with TikTok creators through the Creator Marketplace provides access to established, loyal audiences.',
      keyFeatures: [
        'Algorithm-driven discovery favors quality over follower count',
        'Trending sounds and challenges for organic reach',
        'TikTok Shop for live and in-video commerce',
        'Duets and Stitches for community participation',
        'Creator Marketplace for influencer partnerships',
      ],
    },
  },
]

export function getPlatform(id: string): Platform | undefined {
  return PLATFORMS.find(p => p.id === id)
}
