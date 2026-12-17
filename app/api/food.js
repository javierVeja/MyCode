module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({error:'Method not allowed'});
  const barcode = String(req.query.barcode || '').trim();
  const query = barcode || String(req.query.q || '').trim();
  if (barcode && !/^\d{8,14}$/.test(barcode)) return res.status(400).json({error:'Invalid UPC/EAN barcode'});
  if (!barcode && (query.length < 2 || query.length > 120)) return res.status(400).json({error:'Enter 2-120 characters'});
  const apiKey = process.env.USDA_API_KEY;
  if (!apiKey) return res.status(500).json({error:'USDA_API_KEY is not configured'});
  try {
    const params = new URLSearchParams({api_key:apiKey,query,pageSize:barcode?'50':'15'});
    if (barcode) params.set('dataType','Branded');
    const response = await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?' + params);
    if (!response.ok) throw new Error('USDA status ' + response.status);
    const json = await response.json();
    const normalized = v => String(v || '').replace(/^0+/,'');
    let matches = barcode
   ? (json.foods || []).filter(
        f =>
           f.gtinUpc &&
           normalized(f.gtinUpc) === normalized(barcode)
     )
   : (json.foods || []);

if (barcode && matches.length === 0) {
   try {
      const offResponse = await fetch(
         `https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(barcode)}?fields=code,product_name,brands,nutriments,serving_quantity,serving_size`,
         {
            headers: {
               "User-Agent": "FitTrackPro/1.0 (https://mycode-app.vercel.app)"
            }
         }
      );

      if (offResponse.ok) {
         const offData = await offResponse.json();
         const product = offData.product;

         if (product?.product_name) {
            const nutrients = product.nutriments || {};

            const numberOrNull = (value) => {
               if (value === null || value === undefined || value === "") {
                  return null;
               }

               const n = Number(value);
               return Number.isFinite(n) ? n : null;
            };

            const food = {
               fdcId: null,
               name: product.product_name,
               brand: product.brands || "",
               barcode: product.code || barcode,
               servingSize: numberOrNull(product.serving_quantity),
               servingUnit: "g",
               servingDescription: product.serving_size || "",
               calories: numberOrNull(nutrients["energy-kcal_100g"]),
               protein: numberOrNull(nutrients.proteins_100g),
               carbs: numberOrNull(nutrients.carbohydrates_100g),
               fat: numberOrNull(nutrients.fat_100g),
               source: "Open Food Facts"
            };

            return res.status(200).json({
               query: barcode,
               count: 1,
               foods: [food]
            });
         }
      }
   } catch (error) {
      console.error("Open Food Facts lookup failed:", error);
   }
}
    const foods = matches.map(food => {
      const nutrient = (ids, names) => {
        const n = (food.foodNutrients || []).find(x => ids.includes(Number(x.nutrientId)) || names.includes((x.nutrientName || '').toLowerCase()));
        return n && Number.isFinite(Number(n.value)) ? Number(n.value) : null;
      };
      return {
        fdcId:food.fdcId, name:food.description || 'Unknown food', brand:food.brandOwner || food.brandName || '',
        barcode:food.gtinUpc || '', servingSize:food.servingSize || null,
        servingUnit:food.servingSizeUnit || '', servingDescription:food.householdServingFullText || '',
        calories:nutrient([1008],['energy']), protein:nutrient([1003],['protein']),
        carbs:nutrient([1005],['carbohydrate, by difference']), fat:nutrient([1004],['total lipid (fat)'])
      };
    });
    return res.status(200).json({query,count:foods.length,foods});
  } catch (error) {
    console.error('USDA lookup failed:',error);
    return res.status(502).json({error:'USDA search temporarily unavailable'});
  }
};
