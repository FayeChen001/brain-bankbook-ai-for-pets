# Data and code for: A standardised approach to quantifying activity in domestic dogs

[Access this dataset on Dryad](10.5061/dryad.m0cfxppbs)

`LMM_input_data.csv` - this file containing the raw data used to explore the effect of modifying epoch length and sample frequency on aggregate activity metrics using linear mixed effects models as described in the manuscript.

## Description of the data and file structure

As described above, the data included in `LMM_input_data.csv` was used to examine the effect of epoch length and sample frequency on aggregate activity metrics. There is one row per dog per epoch length, sample frequency and age combination. This data was used to create Figures 5-7 in the manuscript.

#### Columns:

*   `dogCode` - ID of the dog recorded
*   `AgeInMonths` - age of the dog at the time of recording
*   `epochLength` - epoch length used to process the data
*   `sampleFreq` - the data was re-sampled to this frequency for processing
*   `M2_ACC` - the M2<sub>ACC</sub> value computed at this combination of sample frequency and epoch length
*   `M30_ACC` - the M2<sub>ACC</sub> value computed at this combination of sample frequency and epoch length
*   `M60_ACC` - the M2<sub>ACC</sub> value computed at this combination of sample frequency and epoch length

## Code/Software

`getMostActiveMinsThresh.m` - a MATLAB function used to compute the MX<sub>ACC</sub>
outcome metrics that are explored in the manuscript. MATLAB R2021a was used for this analysis. It will compute a single MX<sub>ACC</sub> value for the chosen value of X.

#### Inputs:

*   `activeMinutes` - integer specifying the number of active minutes to use (2, 30 and 60 were used in the manuscript)
*   `svm` - vector magnitude data of a single recording over a 24h period collected from the accelerometer with the same sample frequency as the `sample_Hz` in vector format
*   `sample_Hz` - sample frequency of the recording
*   `epochLength` - smoothing window size in seconds

#### Outputs:

*   `accThresh` - the acceleration threshold (g) above which the dog's X most active minutes (specified by `activeMinutes`) are accumulated over a 24h period

If you use this code, please cite :
Karimjee, Harron, Piercy, Daley (2024), A standardised approach to quantifying activity in domestic dogs, Royal Society Open Science
