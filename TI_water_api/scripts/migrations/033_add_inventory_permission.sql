-- Admin panel permission for Inventarios y almacenes.
-- Frontend also treats role name "admin" as allowed; the API checks this path.

UPDATE roles
SET permissions = permissions || ARRAY['/inventario']::TEXT[]
WHERE LOWER(name) = 'admin'
  AND NOT ('/inventario' = ANY(permissions));
