export interface ImdbRating {
  id: string;
  rating: number;
  votes: number;
}

export interface SearchResultShow {
  mazeId: number;
  name: string;
  premiered: Date | null;
  ended: Date | null;
  rating: number | null;
  imageUrl: string | null;
  summary: string;
  imdb?: ImdbRating;
}
