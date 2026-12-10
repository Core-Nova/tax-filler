/** Colours of the guide's drawing; they live with the other design tokens. */

export type AvatarVariant = 'light' | 'dark';

export interface AvatarColors {
  /** Disc behind the figure. */
  disc: string;
  hair: string;
  skin: string;
  skinShade: string;
  shirt: string;
  cheek: string;
  mouth: string;
  eye: string;
  earring: string;
}

/** Indigo and lilac tones; the dark variant swaps the disc and shirt for the dark brand. */
export const AVATAR_COLORS: Record<AvatarVariant, AvatarColors> = {
  light: {
    disc: '#E0E4FB',
    hair: '#2B2A5A',
    skin: '#F3CBA8',
    skinShade: '#E6B28D',
    shirt: '#4338CA',
    cheek: '#F29C95',
    mouth: '#9A4B3C',
    eye: '#1B1F3B',
    earring: '#F4B740',
  },
  dark: {
    disc: '#272B52',
    hair: '#7B6FC2',
    skin: '#E9BE9A',
    skinShade: '#D6A07B',
    shirt: '#A5B4FC',
    cheek: '#E58C86',
    mouth: '#8A4033',
    eye: '#12131F',
    earring: '#F4B740',
  },
};
