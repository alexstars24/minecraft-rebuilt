import * as THREE from "three";

// Original portal/sky images, independently authored moving projected layers.
export function endPortalMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      portalTexture: { value: texture("textures/entity/end_portal.png") },
      skyTexture: { value: texture("textures/environment/end_sky.png") },
      time: { value: 0 },
    },
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 viewPoint;
      void main(){vec4 v=modelViewMatrix*vec4(position,1.);viewPoint=v.xyz;
      gl_Position=projectionMatrix*v;}`,
    fragmentShader: `uniform sampler2D portalTexture,skyTexture;uniform float time;
      varying vec3 viewPoint;
      void main(){vec2 p=viewPoint.xy/max(.1,-viewPoint.z);vec3 color=vec3(.004,.014,.025);
        for(int i=0;i<16;i++){float n=float(i)+1.;float a=n*1.731;
          mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));
          vec2 uv=fract(r*p*(.35+n*.085)+vec2(n*.143,time*(.003+n*.0004)));
          vec3 dots=texture2D(portalTexture,uv).rgb;
          vec3 tint=vec3(.1+fract(n*.731)*.3,.25+fract(n*.319)*.35,.35+fract(n*.521)*.55);
          color+=dots*tint*(.7/n);
        }
        color+=texture2D(skyTexture,fract(p*.1+vec2(time*.0007))).rgb*.04;
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
}
