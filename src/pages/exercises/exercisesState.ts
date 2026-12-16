import { type CatalogItem, PAGE_SIZE, resolveInitialMuscle } from './catalogIndex';

export interface ExercisesState {
  searchQuery: string;
  selectedMuscle: string;
  selectedEquipment: string;
  cameraOnly: boolean;
  performedOnly: boolean;
  visibleCount: number;
  selectedExercise: CatalogItem | null;
}

export type ExercisesAction =
  | { type: 'SET_SEARCH'; query: string }
  | { type: 'SET_MUSCLE'; muscleKey: string }
  | { type: 'SET_EQUIPMENT'; equipmentKey: string }
  | { type: 'TOGGLE_CAMERA_ONLY' }
  | { type: 'TOGGLE_PERFORMED_ONLY' }
  | { type: 'RESET_FILTERS' }
  | { type: 'LOAD_MORE' }
  | { type: 'SELECT_EXERCISE'; item: CatalogItem }
  | { type: 'CLOSE_SHEET' };

export function initExercisesState(searchParams: URLSearchParams): ExercisesState {
  return {
    searchQuery: searchParams.get('q') ?? '',
    selectedMuscle: resolveInitialMuscle(searchParams.get('muscle')),
    selectedEquipment: 'all',
    cameraOnly: searchParams.get('camera') === '1' || searchParams.get('camera') === 'true',
    performedOnly:
      searchParams.get('performed') === '1' || searchParams.get('performed') === 'true',
    visibleCount: PAGE_SIZE,
    selectedExercise: null,
  };
}

export function exercisesReducer(state: ExercisesState, action: ExercisesAction): ExercisesState {
  switch (action.type) {
    case 'SET_SEARCH':
      return { ...state, searchQuery: action.query, visibleCount: PAGE_SIZE };
    case 'SET_MUSCLE':
      return { ...state, selectedMuscle: action.muscleKey, visibleCount: PAGE_SIZE };
    case 'SET_EQUIPMENT':
      return { ...state, selectedEquipment: action.equipmentKey, visibleCount: PAGE_SIZE };
    case 'TOGGLE_CAMERA_ONLY':
      return { ...state, cameraOnly: !state.cameraOnly, visibleCount: PAGE_SIZE };
    case 'TOGGLE_PERFORMED_ONLY':
      return { ...state, performedOnly: !state.performedOnly, visibleCount: PAGE_SIZE };
    case 'RESET_FILTERS':
      return {
        ...state,
        searchQuery: '',
        selectedMuscle: 'all',
        selectedEquipment: 'all',
        cameraOnly: false,
        performedOnly: false,
        visibleCount: PAGE_SIZE,
      };
    case 'LOAD_MORE':
      return { ...state, visibleCount: state.visibleCount + PAGE_SIZE };
    case 'SELECT_EXERCISE':
      return { ...state, selectedExercise: action.item };
    case 'CLOSE_SHEET':
      return { ...state, selectedExercise: null };
  }
}
