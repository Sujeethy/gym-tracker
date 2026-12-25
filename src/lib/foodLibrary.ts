export interface FoodItem {
	id: string;
	name: string;
	serving: string;
	category: 'Protein' | 'Carbs' | 'Fats' | 'Dairy' | 'Meal';
	kcal: number;
	protein: number;
	carbs: number;
	fat: number;
}

export const FOOD_LIBRARY: FoodItem[] = [
	{ id: 'chicken-breast-100', name: 'Chicken Breast (cooked)', serving: '100 g', category: 'Protein', kcal: 165, protein: 31, carbs: 0, fat: 3.6 },
	{ id: 'chicken-breast-150', name: 'Chicken Breast (cooked)', serving: '150 g', category: 'Protein', kcal: 248, protein: 46.5, carbs: 0, fat: 5.4 },
	{ id: 'whole-egg', name: 'Whole Egg (boiled)', serving: '1 large', category: 'Protein', kcal: 72, protein: 6.3, carbs: 0.4, fat: 4.8 },
	{ id: 'egg-whites-4', name: 'Egg Whites', serving: '4 large', category: 'Protein', kcal: 68, protein: 14.4, carbs: 1, fat: 0.2 },
	{ id: 'whey-scoop', name: 'Whey Protein Isolate', serving: '1 scoop (30 g)', category: 'Protein', kcal: 120, protein: 25, carbs: 2, fat: 1 },
	{ id: 'whey-milk-shake', name: 'Whey + Milk Shake', serving: '1 scoop + 250 ml', category: 'Meal', kcal: 270, protein: 33, carbs: 14, fat: 8.5 },
	{ id: 'paneer-100', name: 'Paneer (regular)', serving: '100 g', category: 'Dairy', kcal: 265, protein: 18, carbs: 3, fat: 20 },
	{ id: 'paneer-lowfat-100', name: 'Low-Fat Paneer', serving: '100 g', category: 'Dairy', kcal: 180, protein: 21, carbs: 3, fat: 9 },
	{ id: 'soya-chunks-50', name: 'Soya Chunks (dry)', serving: '50 g', category: 'Protein', kcal: 172, protein: 26, carbs: 16.5, fat: 0.5 },
	{ id: 'tofu-100', name: 'Firm Tofu', serving: '100 g', category: 'Protein', kcal: 144, protein: 16, carbs: 3, fat: 8 },
	{ id: 'greek-yogurt-150', name: 'Greek Yogurt (plain)', serving: '150 g', category: 'Dairy', kcal: 105, protein: 15, carbs: 6, fat: 2.5 },
	{ id: 'curd-150', name: 'Curd / Dahi (plain)', serving: '150 g', category: 'Dairy', kcal: 98, protein: 5.5, carbs: 7, fat: 5.2 },
	{ id: 'milk-250', name: 'Toned Milk', serving: '250 ml', category: 'Dairy', kcal: 145, protein: 7.8, carbs: 12, fat: 7.5 },
	{ id: 'skim-milk-250', name: 'Skim Milk', serving: '250 ml', category: 'Dairy', kcal: 90, protein: 8.5, carbs: 12.5, fat: 0.5 },
	{ id: 'cottage-cheese-100', name: 'Cottage Cheese (low-fat)', serving: '100 g', category: 'Dairy', kcal: 82, protein: 12, carbs: 3.4, fat: 2.3 },
	{ id: 'salmon-150', name: 'Salmon Fillet (cooked)', serving: '150 g', category: 'Protein', kcal: 312, protein: 30, carbs: 0, fat: 20 },
	{ id: 'tuna-can', name: 'Tuna in Water (drained)', serving: '1 can (120 g)', category: 'Protein', kcal: 132, protein: 29, carbs: 0, fat: 1 },
	{ id: 'lean-beef-150', name: 'Lean Ground Beef (93/7)', serving: '150 g', category: 'Protein', kcal: 245, protein: 32, carbs: 0, fat: 12 },
	{ id: 'turkey-breast-150', name: 'Turkey Breast (cooked)', serving: '150 g', category: 'Protein', kcal: 202, protein: 44, carbs: 0, fat: 1.5 },
	{ id: 'shrimp-150', name: 'Prawns / Shrimp (cooked)', serving: '150 g', category: 'Protein', kcal: 148, protein: 31, carbs: 1, fat: 1.5 },
	{ id: 'dal-cooked-200', name: 'Dal (cooked bowl)', serving: '200 g', category: 'Protein', kcal: 210, protein: 12, carbs: 32, fat: 3.5 },
	{ id: 'chana-cooked-150', name: 'Chickpeas / Chana (cooked)', serving: '150 g', category: 'Carbs', kcal: 245, protein: 13, carbs: 41, fat: 3.8 },
	{ id: 'rajma-cooked-150', name: 'Rajma / Kidney Beans', serving: '150 g', category: 'Carbs', kcal: 190, protein: 13, carbs: 34, fat: 0.8 },
	{ id: 'white-rice-200', name: 'Cooked White Rice', serving: '200 g', category: 'Carbs', kcal: 260, protein: 5, carbs: 56, fat: 0.6 },
	{ id: 'white-rice-300', name: 'Cooked White Rice', serving: '300 g', category: 'Carbs', kcal: 390, protein: 7.5, carbs: 84, fat: 0.9 },
	{ id: 'brown-rice-200', name: 'Cooked Brown Rice', serving: '200 g', category: 'Carbs', kcal: 222, protein: 5, carbs: 46, fat: 1.8 },
	{ id: 'oats-60', name: 'Rolled Oats (dry)', serving: '60 g', category: 'Carbs', kcal: 230, protein: 8, carbs: 40, fat: 4 },
	{ id: 'oats-80', name: 'Rolled Oats (dry)', serving: '80 g', category: 'Carbs', kcal: 307, protein: 10.7, carbs: 53, fat: 5.3 },
	{ id: 'roti-2', name: 'Whole Wheat Roti / Chapati', serving: '2 medium', category: 'Carbs', kcal: 210, protein: 7, carbs: 40, fat: 2.5 },
	{ id: 'ww-bread-2', name: 'Whole Wheat Bread', serving: '2 slices', category: 'Carbs', kcal: 160, protein: 8, carbs: 28, fat: 2 },
	{ id: 'pasta-cooked-200', name: 'Cooked Pasta', serving: '200 g', category: 'Carbs', kcal: 290, protein: 10, carbs: 56, fat: 2 },
	{ id: 'sweet-potato-200', name: 'Sweet Potato (baked)', serving: '200 g', category: 'Carbs', kcal: 180, protein: 4, carbs: 41, fat: 0.3 },
	{ id: 'potato-200', name: 'Boiled Potato', serving: '200 g', category: 'Carbs', kcal: 174, protein: 4, carbs: 40, fat: 0.2 },
	{ id: 'banana', name: 'Banana (medium)', serving: '1 fruit', category: 'Carbs', kcal: 105, protein: 1.3, carbs: 27, fat: 0.4 },
	{ id: 'apple', name: 'Apple (medium)', serving: '1 fruit', category: 'Carbs', kcal: 95, protein: 0.5, carbs: 25, fat: 0.3 },
	{ id: 'peanut-butter-32', name: 'Peanut Butter', serving: '2 tbsp (32 g)', category: 'Fats', kcal: 190, protein: 8, carbs: 6, fat: 16 },
	{ id: 'almonds-30', name: 'Almonds', serving: '30 g', category: 'Fats', kcal: 174, protein: 6.4, carbs: 6.5, fat: 15 },
	{ id: 'walnuts-30', name: 'Walnuts', serving: '30 g', category: 'Fats', kcal: 196, protein: 4.5, carbs: 4, fat: 19.5 },
	{ id: 'avocado-half', name: 'Avocado', serving: '1/2 fruit (75 g)', category: 'Fats', kcal: 120, protein: 1.5, carbs: 6, fat: 11 },
	{ id: 'olive-oil-tbsp', name: 'Olive Oil', serving: '1 tbsp (14 g)', category: 'Fats', kcal: 119, protein: 0, carbs: 0, fat: 13.5 },
	{ id: 'ghee-tsp', name: 'Ghee', serving: '1 tsp (5 g)', category: 'Fats', kcal: 45, protein: 0, carbs: 0, fat: 5 },
	{ id: 'protein-bar', name: 'Protein Bar (standard)', serving: '1 bar (60 g)', category: 'Meal', kcal: 210, protein: 20, carbs: 22, fat: 7 },
	{ id: 'chicken-rice-bowl', name: 'Chicken & Rice Bowl', serving: '150 g + 250 g', category: 'Meal', kcal: 573, protein: 53, carbs: 70, fat: 6.2 },
	{ id: 'egg-toast-meal', name: '3 Eggs + 2 Toast', serving: '1 plate', category: 'Meal', kcal: 376, protein: 27, carbs: 29, fat: 16.4 },
];

export function searchFoods(query: string, customFoods: FoodItem[] = []): FoodItem[] {
	const all = [...customFoods, ...FOOD_LIBRARY];
	const q = query.trim().toLowerCase();
	if (!q) return all;
	return all.filter(
		(item) =>
			item.name.toLowerCase().includes(q) ||
			item.category.toLowerCase().includes(q) ||
			item.serving.toLowerCase().includes(q)
	);
}
