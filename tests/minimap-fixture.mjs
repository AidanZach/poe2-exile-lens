// Synthetic shader with the supported colour/alpha operations. No game asset.
export const blending=`float4 main() {
 float4 walkable_color = float4(1.0f, 1.0f, 1.0f, 0.01f);
 float4 walkability_map_color = lerp(walkable_color, float4(0.5f, 0.5f, 1.0f, 0.5f), walkable_to_edge_ratio);
 float visibility = mask.r * 2.0f;
 float unexplored_edge = saturate(visibility * (1.0f - visibility) * 4.0f * saturate(2.0f - 2.0f * walkable_dist));
 float4 geometry_sample = sample;
 float color_key_fade = saturate(length(geometry_sample.rgb) * 50.0f);
 geometry_sample.a *= color_key_fade;
 walkability_map_color = lerp(walkability_map_color * float4(1.0f, 1.0f, 1.0f, visibility), float4(0.0f, 0.5f, 1.0f, 0.5f), pow(saturate(unexplored_edge), 25.0f));
 geometry_sample.a *= geometry_opacity;
 walkability_map_color.a *= walkability_opacity;
 return walkability_map_color;
}
`;
