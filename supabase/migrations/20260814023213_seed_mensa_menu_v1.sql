insert into public.categories (name, slug, sort_order, active) values
('Mains','mains',1,true),
('Sides & Snacks','sides',2,true),
('Drinks','drinks',3,true),
('Fruits & Extras','extras',4,true)
on conflict (slug) do update set name=excluded.name, sort_order=excluded.sort_order, active=excluded.active;

insert into public.menu_items (category_id,name,description,ingredients,image_url,price,is_halal,is_spicy,is_vegetarian,active)
select c.id, v.name, v.description, v.ingredients, v.image_url, v.price, v.is_halal, v.is_spicy, v.is_vegetarian, true
from (values
('mains','Chicken Biryani','Fragrant basmati rice with spiced chicken and herbs',array['Basmati rice','Chicken','Onion','Ginger','Garlic','Garam masala'],'https://images.unsplash.com/photo-1563379091339-03246963d96c?w=700&h=700&fit=crop',180,true,true,false),
('mains','Beef Pilau','Kenyan-style pilau with tender beef and aromatic spices',array['Rice','Beef','Onion','Pilau masala'],'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=700&h=700&fit=crop',160,true,false,false),
('mains','Githeri Special','Maize and bean mix with avocado and greens',array['Maize','Beans','Avocado','Spinach'],'https://images.unsplash.com/photo-1512621776951-a57141e2eefd?w=700&h=700&fit=crop',90,true,false,true),
('sides','Spicy Fries','Crispy golden fries tossed in peri-peri seasoning',array['Potatoes','Oil','Peri-peri seasoning','Salt'],'https://images.unsplash.com/photo-1630384060421-cb20d0e0649d?w=700&h=700&fit=crop',80,true,true,true),
('sides','Vegetable Samosas','Crispy pastry filled with seasoned vegetables',array['Wheat pastry','Potato','Peas','Carrot','Spices'],'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=700&h=700&fit=crop',50,true,true,true),
('drinks','Fresh Passion Juice','Chilled passion fruit juice, no added sugar',array['Passion fruit','Water','Ice'],'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=700&h=700&fit=crop',50,true,false,true),
('drinks','Mango Juice','Sweet mango blend, served ice cold',array['Mango','Water','Ice'],'https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?w=700&h=700&fit=crop',50,true,false,true),
('drinks','Bottled Water','Chilled mineral water, 500ml',array['Mineral water'],'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=700&h=700&fit=crop',30,true,false,true),
('extras','Banana','Ripe sweet banana',array['Banana'],'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=700&h=700&fit=crop',20,true,false,true)
) as v(slug,name,description,ingredients,image_url,price,is_halal,is_spicy,is_vegetarian)
join public.categories c on c.slug=v.slug
where not exists (select 1 from public.menu_items m where m.name=v.name);

insert into public.daily_menu (menu_item_id,service_date,meal_name,stock_capacity,remaining_stock,sold_out)
select m.id,current_date,'Lunch',50,50,false
from public.menu_items m
where m.active
  and not exists (select 1 from public.daily_menu d where d.menu_item_id=m.id and d.service_date=current_date);
