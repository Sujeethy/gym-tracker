// USDA FoodData Central SR Legacy (April 2018), per 100 g edible portion. Null = unavailable.
// https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
// Nutrient IDs [1106, 1165, 1166, 1167, 1170, 1175, 1176, 1190, 1178, 1162, 1114, 1109, 1185]
export const references = {
	chicken: {
		id: 171477,
		name: 'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
		values: [6.0, 0.07, 0.114, 13.712, 0.965, 0.6, null, 4.0, 0.34, 0.0, 0.1, 0.27, 0.3],
	},
	soya: {
		id: 174275,
		name: 'Soy flour, defatted',
		values: [2.0, 0.698, 0.253, 2.612, 1.995, 0.574, null, 305.0, 0.0, 0.0, 0.0, 0.12, 4.1],
	},
	paneer: {
		id: 171248,
		name: 'Cheese, ricotta, part skim milk',
		values: [107.0, 0.021, 0.185, 0.078, 0.242, 0.02, null, 13.0, 0.29, 0.0, 0.1, 0.07, 0.7],
	},
	veg: {
		id: 170050,
		name: 'Tomatoes, red, ripe, cooked',
		values: [24.0, 0.036, 0.022, 0.532, 0.129, 0.079, null, 13.0, 0.0, 22.8, 0.0, 0.56, 2.8],
	},
	dal: {
		id: 172421,
		name: 'Lentils, mature seeds, cooked, boiled, without salt',
		values: [0.0, 0.169, 0.073, 1.06, 0.638, 0.178, null, 181.0, 0.0, 1.5, 0.0, 0.11, 1.7],
	},
	chana: {
		id: 173756,
		name: 'Chickpeas (garbanzo beans, bengal gram), mature seeds, raw',
		values: [3.0, 0.477, 0.212, 1.541, 1.588, 0.535, null, 557.0, 0.0, 4.0, 0.0, 0.82, 9.0],
	},
	banana: {
		id: 173944,
		name: 'Bananas, raw',
		values: [3.0, 0.031, 0.073, 0.665, 0.334, 0.367, null, 20.0, 0.0, 8.7, 0.0, 0.1, 0.5],
	},
	seeds: {
		id: 169134,
		name: 'Pomegranates, raw',
		values: [0.0, 0.067, 0.053, 0.293, 0.377, 0.075, null, 38.0, 0.0, 10.2, 0.0, 0.6, 16.4],
	},
	oats: {
		id: 169705,
		name: "Oats (Includes foods for USDA's Food Distribution Program)",
		values: [0.0, 0.763, 0.139, 0.961, 1.349, 0.119, null, 56.0, 0.0, 0.0, 0.0, null, null],
	},
	curd: {
		id: 171284,
		name: 'Yogurt, plain, whole milk',
		values: [27.0, 0.029, 0.142, 0.075, 0.389, 0.032, null, 7.0, 0.37, 0.5, 0.1, 0.06, 0.2],
	},
	peanuts: {
		id: 173806,
		name: 'Peanuts, all types, dry-roasted, without salt',
		values: [0.0, 0.152, 0.197, 14.355, 1.011, 0.466, null, 97.0, 0.0, 0.0, 0.0, 4.93, 0.0],
	},
	rice: {
		id: 169757,
		name: 'Rice, white, long-grain, regular, unenriched, cooked without salt',
		values: [0.0, 0.02, 0.013, 0.4, 0.39, 0.093, null, 3.0, 0.0, 0.0, 0.0, 0.04, 0.0],
	},
	egg: {
		id: 173424,
		name: 'Egg, whole, cooked, hard-boiled',
		values: [149.0, 0.066, 0.513, 0.064, 1.398, 0.121, null, 44.0, 1.11, 0.0, 2.2, 1.03, 0.3],
	},
	guava: {
		id: 173044,
		name: 'Guavas, common, raw',
		values: [31.0, 0.067, 0.04, 1.084, 0.451, 0.11, null, 49.0, 0.0, 228.3, 0.0, 0.73, 2.6],
	},
	dates: {
		id: 171726,
		name: 'Dates, deglet noor',
		values: [0.0, 0.052, 0.066, 1.274, 0.589, 0.165, null, 19.0, 0.0, 0.4, 0.0, 0.05, 2.7],
	},
} as const;
