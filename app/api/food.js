module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({error:'Method not allowed'});
  const query = String(req.query.q || '').trim().slice(0,120);
  if (query.length < 2) return res.status(400).json({error:'Enter at least 2 characters'});
  const apiKey = process.env.USDA_API_KEY;
  if (!apiKey) return res.status(500).json({error:'USDA_API_KEY is not configured'});
  try {
    const params = new URLSearchParams({api_key:apiKey,query,pageSize:'12'});
    const upstream = await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?' + params);
    if (!upstream.ok) throw new Error('USDA returned ' + upstream.status);
    const json = await upstream.json();
    const foods = (json.foods || []).map(food => {
      const nutrient = (ids, names) => {
        const n = (food.foodNutrients || []).find(x => ids.includes(Number(x.nutrientId)) || names.includes((x.nutrientName || '').toLowerCase()));
        return n ? Number(n.value) : null;
      };
      // USDA search nutrients are generally per 100g; energy nutrient 1008 is kcal.
      // Avoid accidentally displaying kJ (nutrient 1062) as kcal.
      const calories = nutrient([1008],['energy']);
      return {
        fdcId:food.fdcId, name:food.description || 'Unknown food',
        brand:food.brandOwner || food.brandName || '', barcode:food.gtinUpc || '',
        servingSize:food.servingSize || null, servingUnit:food.servingSizeUnit || '',
        calories, protein:nutrient([1003],['protein']),
        carbs:nutrient([1005],['carbohydrate, by difference']),
        fat:nutrient([1004],['total lipid (fat)'])
      };
    });
    res.setHeader('Cache-Control','public, max-age=60, s-maxage=3600');
    return res.status(200).json({query,count:foods.length,foods});
  } catch (error) {
    console.error('USDA lookup failed',error);
    return res.status(502).json({error:'USDA search temporarily unavailable'});
  }
};
