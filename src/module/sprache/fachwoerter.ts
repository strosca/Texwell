// Fachwörter und Namen, die LTeX+ nicht kennt, vor allem aus Mathe, Physik und Technik.
// Gebeugte Formen erkennt `fachwort` selbst, hier steht nur die Grundform.

const NAMEN = `Abel Ampère Arrhenius Avogadro Banach Barnsley Bayes Bernoulli Bessel Bézier Biot Birkhoff Bloch Bode Boltzmann Born Bragg Bravais Brillouin Brown
Butterworth Carnot Cartan Cauchy Cayley Chebyshev Tschebyscheff Cholesky Clausius Clebsch Coriolis Coulomb Courant Crank Curie Dalton Debye Dedekind Descartes Dirac Dirichlet
Doppler Duffing Dyson Ehrenfest Eigen Euler Fabry Faraday Feigenbaum Fermat Fermi Feynman Fick Fisher Floquet Fourier Fraunhofer Fréchet Fredholm Fresnel Friedrichs Frobenius
Galerkin Galilei Galois Gibbs Ginzburg Gordan Gram Green Hadamard Hall Hamilton Hamming Hann Hausdorff Heaviside Heisenberg Helmholtz Hénon Hermite Hertz Hesse Heun Higgs Hilbert
Hooke Hopf Householder Hurwitz Huygens Ising Itô Jacobi Jordan Josephson Joule Julia Kalman Karush Kirchhoff Klein Koch Kolmogorov Kolmogorow Korteweg Kramers Kronecker Krylov Kuhn Kutta
Lagrange Laguerre Landau Langevin Laplace Laurent Lebesgue Legendre Leibniz Lennard Lenz Levenberg Lewy Lindblad Liouville Lipschitz Ljapunow Lorentz Lorenz Lotka Lyapunov Mach Mandelbrot Markov Markow Marquardt
Mathieu Maxwell Menger Mercator Michelson Mie Miller Minkowski Möbius Monte Moore Morse Navier Nernst Neumann Newton Nicolson Noether Nyquist Ohm Onsager Padé Parseval Pascal Pauli Peano Péclet
Peltier Penrose Perot Petrov Pearson Planck Plancherel Poincaré Poiseuille Poisson Prandtl Rabi Raman Raphson Rayleigh Reynolds Riccati Riemann Ritz Runge Rutherford Rydberg Sankey Schmidt Schottky
Schrödinger Schur Schwarz Schwarzschild Seebeck Seidel Shannon Sierpinski Sierpiński Simpson Snellius Sobolev Sommerfeld Stefan Stirling Stokes Strouhal Student Sturm Taylor Tesla Thévenin Tikhonov Toeplitz Torricelli
Townsend Tucker Turing Vandermonde Venn Verlet Volta Volterra Vries Waals Weber Weierstraß Welch Linnik Blackman Savitzky Golay Mirau Kaiser Parzen Gabor Lissajous Nipkow Gouy Sagnac Hilbert Daubechies Simulink Thorlabs Zeiss Keysight Tektronix Arduino Siemens Bosch Wentzel Weyl Wheatstone Wien Wiener Wronski Young Zeeman Zener`

const WOERTER = `adiabatisch affin Allpass anharmonisch anisotrop Anisotropie antisymmetrisch aperiodisch äquidistant äquipotential Attraktor bifurkieren Bifurkation Bifurkationsdiagramm biharmonisch bijektiv bilinear Bilinearform
Box-Counting chaotisch charakteristisch deterministisch diagonalisierbar Diagonalisierbarkeit Diffeomorphismus differenzierbar Differenzierbarkeit diffusiv Dimensionslosigkeit Diskretisierung Diskretisierungsfehler dispersiv dissipativ
echtzeitfähig Eigenfrequenz Eigenfunktion Eigenmode Eigenraum Eigenschwingung Eigenvektor Eigenwert Eigenwertproblem elastisch elektromagnetisch ergodisch Ergodizität erzwungen exergetisch Exergie explizit
Faltungssatz Fehlerfortpflanzung Fixpunkt Fluktuation Fraktal fraktal Frequenzgang Frequenzkamm Funktional gaußsch gaußförmig Glattheit Gradientenverfahren Grenzzyklus Hermitizität hermitesch heteroklin Hochpass Holomorphie
holomorph homogenisieren homoklin Homomorphismus Hyperebene Hysterese hyperbolisch hochfrequent idempotent Idempotenz implizit infinitesimal inhomogen injektiv inkompressibel Integrabilität integrierbar interpolieren Invarianz irreduzibel Irreversibilität
isentrop isobar isochor isochron Isochronie Isomorphismus isotherm Isotherme isotrop Isotropie iterativ kanonisch kausal Kausalität kommutativ Kommutator konjugiert Konditionszahl konservativ konvergieren Korrelator Korrelationsfunktion
Kovarianz Kovarianzmatrix kovariant kontravariant kurzwellig Laminarität laminar langwellig Leckeffekt linearisieren Linearisierung Linearkombination Lösungsraum Magnetisierung Magnon Metrik Mikrocontroller monoton Monotonie multimodal
Nebenbedingung Nichtlinearität nichtlinear Nichtdiagonalelement normieren Normierung Normalform normalverteilt Nullstelle numerisch Observable orthogonal Orthogonalität orthonormal Orthonormalbasis Oszillator oszillieren parametrisieren
Parametrisierung Periodendauer Periodenverdopplung Permeabilität Permittivität Phasenporträt Phasenraum Phononen Phonon Plasmon Polariton Pol-Nullstellen-Diagramm Potentialtopf Potenzreihe Präzession Quadratur quadratintegrierbar Quasiteilchen quantisieren
Quantisierung Rauschterm Rekursion rekursiv Relaxationszeit renormieren Renormierung Residuensatz Residuum reskalieren Reskalierung resonant Resonanzkurve rücktreibend Sägezahn schiefsymmetrisch Schrittweite Schrittweitensteuerung Schwebung selbstadjungiert Selbstähnlichkeit
selbstähnlich Separatrix singulär Singularität Singulärwertzerlegung Skalarprodukt skalieren Skyrmion Soliton Spektraldichte Spinnwebdiagramm Spinor Standardabweichung stetig Steifigkeit stochastisch strukturstabil Substitution superdiffusiv
surjektiv symplektisch Tiefpass Tensorprodukt Topologie topologisch Trajektorie transient Transversalwelle Trennungsansatz trigonometrisch triklin Turbulenz überabzählbar überdämpft Übertragungsfunktion überbestimmt unitär Unitarität unterbestimmt unterdämpft Variationsprinzip
Vektorraum Verzweigungspunkt Viskosität wegunabhängig Wellenpaket Wellenvektor Wellenzahl Wirkungsquantum wohldefiniert Zeitentwicklungsoperator Zeitinvarianz zeitinvariant Zeitskala Zentraldifferenz zustandsabhängig Zustandsraum Zustandssumme zyklisch
Kollimierung kollimieren Kosinusterm Sinusterm feinschrittig grobschrittig Piezo Piezos Piezoaktor Piezoaktuator Aktuator Jitter Fit Fits Unwrapping Aliasing Dithering Speckle Chirp Peak Peaks
Interferogramm Anti-Windup Windup Simulink Simscape Stateflow Matlab Workspace Script Toolbox Plugin Feedforward Feedback Setup Setpoint Offset Overshoot Sampling Trigger Testbench Firmware Dashboard Backend Frontend
ausregeln einregeln nachregeln Ausregelzeit überschwingen Überschwingweite Anregelzeit Sollwertsprung Lastsprung Momentenquelle Stellgröße Regelstrecke
Backpropagation Datensatz Datensätze Embedding Encoder Decoder Framework Hyperparameter Kreuzvalidierung Overfitting Python Regularisierung Tokenizer Trainingsdaten Transformer vortrainiert
soll ist arctan arcsin arccos tanh sinh cosh nm µm mm cm km kg mg ms µs ns Hz kHz MHz GHz kW MW mV kV mA kN Nm kPa MPa dB dBm bit kbit Mbit kB MB GB Sa kSa MSa GSa rad rel min max arg sgn grad rot div Abb Tab Gl Kap ca bzw ggf vgl`

const teile = (t: string) => t.split(/\s+/).filter(Boolean)
const namen = new Set(teile(NAMEN).flatMap((n) => [n, `${n}s`]))
const woerter = new Set(teile(WOERTER))

const ENDUNGEN = ['', 'e', 'n', 's', 'en', 'er', 'es', 'em', 'ern', 'er', 'te', 'ten', 'ter', 'tes', 'tem']
/** Ob ein Wort oder eine gebeugte Form davon in der Liste steht. Am Satzanfang darf Kleines groß sein. */
export function inListe(wort: string, liste: ReadonlySet<string>): boolean {
  for (const w of [wort, wort[0]?.toLowerCase() + wort.slice(1)]) {
    if (liste.has(w)) return true
    for (const e of ENDUNGEN) {
      if (!e || !w.endsWith(e)) continue
      const stamm = w.slice(0, -e.length)
      // Kurze Stämme passen zu leicht auf etwas anderes. Bei „Trajektorie“ kommt nur ein n dazu, bei Verben fällt das „en“ weg.
      if (stamm.length >= 5 && (liste.has(stamm) || (e !== 's' && liste.has(`${stamm}e`)) || (/^(t|e$)/.test(e) && /ier$/.test(stamm) && liste.has(`${stamm}en`)))) return true
    }
  }
  return false
}

export const fachwort = (wort: string) => namen.has(wort) || inListe(wort, woerter)
